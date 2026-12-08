'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';

// Notification links point at /shop/orders/<id>; the orders page shows every order with its actions.
export default function ShopOrderLink() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  useEffect(() => router.replace(`/shop/orders#${id}`), [id, router]);
  return null;
}
