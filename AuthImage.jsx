import React, { useEffect, useState } from 'react';
import { api } from '../api/client';
import { getInitials } from '../utils/format';

export function CustomerAvatar({ customerId, name, hasPhoto, size = 'md' }) {
  const [src, setSrc] = useState(null);

  useEffect(() => {
    let active = true;
    let url = null;
    if (customerId && hasPhoto) {
      api.blobUrl(`/api/customers/${customerId}/photo`).then((res) => {
        if (!active) {
          if (res) URL.revokeObjectURL(res);
          return;
        }
        url = res;
        setSrc(res);
      });
    } else {
      setSrc(null);
    }
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [customerId, hasPhoto]);

  const dims = {
    sm: 'w-8 h-8 text-xs',
    md: 'w-10 h-10 text-sm',
    lg: 'w-16 h-16 text-xl',
    xl: 'w-20 h-20 text-2xl',
  }[size] || 'w-10 h-10 text-sm';

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={`${dims} rounded-xl object-cover ring-2 ring-white dark:ring-slate-800 shadow-sm shrink-0`}
      />
    );
  }

  return (
    <div
      className={`${dims} rounded-xl bg-gradient-to-br from-brand-500 to-violet-600 text-white font-bold flex items-center justify-center shadow-sm shrink-0`}
    >
      {getInitials(name)}
    </div>
  );
}
