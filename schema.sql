-- ============================================================================
-- PG Management System - Complete Relational MySQL 8.0 Schema
-- ============================================================================
-- Usage:
--   mysql -u root -p < database/schema.sql
-- ============================================================================

CREATE DATABASE IF NOT EXISTS pg_management
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE pg_management;

-- ----------------------------------------------------------------------------
-- 1. Admins (Authentication & Session Security)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS admins (
  id INT AUTO_INCREMENT PRIMARY KEY,
  username VARCHAR(60) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role VARCHAR(30) NOT NULL DEFAULT 'admin',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  last_login_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS revoked_tokens (
  id INT AUTO_INCREMENT PRIMARY KEY,
  jti VARCHAR(64) NOT NULL UNIQUE,
  expires_at DATETIME NOT NULL,
  revoked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_revoked_expires (expires_at)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 2. Rooms & Beds (Occupancy & Double-Allocation Prevention)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS rooms (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_number VARCHAR(20) NOT NULL UNIQUE,
  floor_number INT NOT NULL DEFAULT 1,
  room_type VARCHAR(40) NOT NULL DEFAULT 'Double Sharing',
  total_beds INT NOT NULL CHECK (total_beds >= 1 AND total_beds <= 20),
  monthly_rent DECIMAL(10, 2) NOT NULL CHECK (monthly_rent >= 0),
  amenities VARCHAR(500) NULL,
  notes TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_rooms_floor (floor_number),
  INDEX idx_rooms_type (room_type)
) ENGINE=InnoDB;

-- Customers table is declared before FK back-references from beds
CREATE TABLE IF NOT EXISTS customers (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_code VARCHAR(30) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  mobile VARCHAR(20) NOT NULL UNIQUE,
  email VARCHAR(160) NULL,
  emergency_contact_name VARCHAR(120) NULL,
  emergency_contact_number VARCHAR(20) NOT NULL,
  address TEXT NOT NULL,
  id_proof_type VARCHAR(40) NULL,
  id_proof_number VARCHAR(60) NULL,
  photo_filename VARCHAR(255) NULL,
  joining_date DATE NOT NULL,
  expected_checkout_date DATE NULL,
  actual_checkout_date DATE NULL,
  room_id INT NULL,
  bed_id INT NULL UNIQUE,
  monthly_rent DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (monthly_rent >= 0),
  security_deposit DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (security_deposit >= 0),
  rent_due_day INT NOT NULL DEFAULT 5 CHECK (rent_due_day BETWEEN 1 AND 28),
  status ENUM('active', 'former') NOT NULL DEFAULT 'active',
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_customers_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
  INDEX idx_customers_status (status),
  INDEX idx_customers_name (full_name),
  INDEX idx_customers_joining (joining_date),
  INDEX idx_customers_checkout (expected_checkout_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS beds (
  id INT AUTO_INCREMENT PRIMARY KEY,
  room_id INT NOT NULL,
  bed_number VARCHAR(20) NOT NULL,
  is_occupied BOOLEAN NOT NULL DEFAULT FALSE,
  current_customer_id INT NULL UNIQUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_room_bed (room_id, bed_number),
  CONSTRAINT fk_beds_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE CASCADE,
  CONSTRAINT fk_beds_customer FOREIGN KEY (current_customer_id) REFERENCES customers(id) ON DELETE SET NULL,
  INDEX idx_beds_occupied (is_occupied)
) ENGINE=InnoDB;

ALTER TABLE customers
  ADD CONSTRAINT fk_customers_bed FOREIGN KEY (bed_id) REFERENCES beds(id) ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 3. Customer Stay & Room Allocation History
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS stay_history (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  room_id INT NULL,
  bed_id INT NULL,
  room_number_snapshot VARCHAR(20) NOT NULL,
  bed_number_snapshot VARCHAR(20) NOT NULL,
  event_type ENUM('joined', 'room_transfer', 'checked_out', 'rejoined') NOT NULL,
  event_date DATE NOT NULL,
  expected_checkout_date DATE NULL,
  monthly_rent_snapshot DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
  notes VARCHAR(500) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_stay_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_stay_room FOREIGN KEY (room_id) REFERENCES rooms(id) ON DELETE SET NULL,
  CONSTRAINT fk_stay_bed FOREIGN KEY (bed_id) REFERENCES beds(id) ON DELETE SET NULL,
  INDEX idx_stay_customer (customer_id),
  INDEX idx_stay_event_date (event_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 4. Fee Management (Monthly Invoices + Confirmed Payment Transactions)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  receipt_number VARCHAR(40) NULL UNIQUE,
  customer_id INT NOT NULL,
  billing_month VARCHAR(7) NOT NULL COMMENT 'YYYY-MM format',
  payment_type ENUM('rent', 'deposit', 'maintenance', 'other') NOT NULL DEFAULT 'rent',
  amount_due DECIMAL(10, 2) NOT NULL CHECK (amount_due >= 0),
  amount_paid DECIMAL(10, 2) NOT NULL DEFAULT 0.00 CHECK (amount_paid >= 0),
  due_date DATE NOT NULL,
  payment_date DATE NULL,
  payment_method ENUM('Cash', 'UPI', 'Bank Transfer') NULL,
  transaction_reference VARCHAR(120) NULL,
  status ENUM('pending', 'partial', 'paid', 'overdue') NOT NULL DEFAULT 'pending',
  is_confirmed BOOLEAN NOT NULL DEFAULT FALSE,
  reminder_sent_at DATETIME NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_customer_month_type (customer_id, billing_month, payment_type),
  CONSTRAINT fk_payments_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  INDEX idx_payments_month (billing_month),
  INDEX idx_payments_status (status),
  INDEX idx_payments_due_date (due_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payment_transactions (
  id INT AUTO_INCREMENT PRIMARY KEY,
  payment_id INT NOT NULL,
  receipt_number VARCHAR(40) NOT NULL UNIQUE,
  amount DECIMAL(10, 2) NOT NULL CHECK (amount > 0),
  payment_date DATE NOT NULL,
  payment_method ENUM('Cash', 'UPI', 'Bank Transfer') NOT NULL,
  transaction_reference VARCHAR(120) NULL,
  notes VARCHAR(500) NULL,
  recorded_by_admin_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tx_payment FOREIGN KEY (payment_id) REFERENCES payments(id) ON DELETE CASCADE,
  CONSTRAINT fk_tx_admin FOREIGN KEY (recorded_by_admin_id) REFERENCES admins(id) ON DELETE SET NULL,
  INDEX idx_tx_payment_date (payment_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 5. Vaccination / Health Records (Private - Admin Only)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS vaccination_records (
  id INT AUTO_INCREMENT PRIMARY KEY,
  customer_id INT NOT NULL,
  vaccine_name VARCHAR(120) NOT NULL,
  vaccination_date DATE NOT NULL,
  doses_taken INT NOT NULL DEFAULT 1 CHECK (doses_taken >= 1),
  next_dose_date DATE NULL,
  status ENUM('partially_vaccinated', 'fully_vaccinated', 'booster_due', 'completed') NOT NULL DEFAULT 'partially_vaccinated',
  certificate_filename VARCHAR(255) NULL,
  certificate_original_name VARCHAR(255) NULL,
  notes TEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_vax_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  INDEX idx_vax_customer (customer_id),
  INDEX idx_vax_next_dose (next_dose_date)
) ENGINE=InnoDB;

-- ----------------------------------------------------------------------------
-- 6. Notifications
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS notifications (
  id INT AUTO_INCREMENT PRIMARY KEY,
  type ENUM('fee_due', 'fee_overdue', 'new_customer', 'upcoming_checkout', 'vaccine_due', 'system') NOT NULL,
  severity ENUM('info', 'warning', 'danger', 'success') NOT NULL DEFAULT 'info',
  title VARCHAR(180) NOT NULL,
  message TEXT NOT NULL,
  dedupe_key VARCHAR(180) NULL UNIQUE,
  related_entity_type VARCHAR(40) NULL,
  related_entity_id INT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_notif_read (is_read),
  INDEX idx_notif_type (type),
  INDEX idx_notif_created (created_at)
) ENGINE=InnoDB;
