'use client';

import React from 'react';
import ItemTransferManager from '@/components/ItemTransferManager';

export default function ItemTransfersPage() {
  return (
    <div className="space-y-6">
      <ItemTransferManager defaultType="UNIFORM" />
    </div>
  );
}
