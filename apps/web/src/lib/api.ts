'use client';

// Typed client for the care-network API (services/api), proxied same-origin under /api by next.config.mjs.
// The session is an httpOnly cookie, so nothing secret is ever readable from JavaScript.

export type Role = 'patient' | 'doctor' | 'shop' | 'partner' | 'admin';

export interface Availability { days: number[]; start: string; end: string; slot_minutes: number }
export interface DoctorProfile {
  registration_no: string; specialty: string; qualification: string; facility: string;
  facility_type: 'govt_hospital' | 'phc' | 'chc' | 'clinic'; city: string; fee: number; languages: string; bio: string;
  availability?: Availability;
}
export interface ShopProfile { shop_name: string; license_no: string; hours: string }
export interface PartnerProfile { vehicle: 'walk' | 'bicycle' | 'motorbike'; id_proof_last4: string; available: boolean; service_km: number }
export interface NovuConfig { app_id: string; subscriber_id: string; hash: string; api_url: string; socket_url: string }
export interface Me {
  id: string; role: Role; phone: string; name: string; lang: string; lat: number | null; lng: number | null;
  pincode: string | null; address: string | null; verified: boolean; verify_note: string;
  consent_version: string | null; needs_consent: boolean;
  email: string | null; age: number | null; sex: 'female' | 'male' | 'other' | null; abha: string | null; google: boolean;
  novu?: NovuConfig | null;
  doctor?: DoctorProfile; shop?: ShopProfile; partner?: PartnerProfile;
}
export interface Doctor {
  id: string; name: string; specialty: string; qualification: string; facility: string; facility_type: DoctorProfile['facility_type'];
  city: string; fee: number; languages: string; bio: string; pincode: string | null; lat: number | null; lng: number | null;
  availability: Availability | null; distance_km: number | null;
  registration_no: string; rating: number | null; reviews: number;
  recent_reviews?: { stars: number; text: string; created_at: string }[];
}
export interface SharedScan {
  id: string; outcome: string; top_class: string; probabilities: Record<string, number>; model_version: string;
  spot_name: string; note: string; created_at: string; image_url: string;
}
export type ApptStatus = 'requested' | 'confirmed' | 'completed' | 'cancelled' | 'no_show';
export interface Appointment {
  id: string; status: ApptStatus; start_at: string; patient_name: string; patient_age: number | null; reason: string;
  auto_send_rx: boolean; created_at: string; token_no: number | null; mode: 'in_person' | 'video'; video_url: string | null;
  review?: { stars: number; text: string } | null;
  patient?: { name: string; phone: string; pincode: string | null; age: number | null; sex: string | null; abha: string | null }; // doctor's view only
  doctor: { id: string; name: string; facility: string; city: string; facility_type: string; lat: number | null; lng: number | null };
  scan: SharedScan | null;
  prescriptions?: { id: string; created_at: string; items: number }[];
}
export interface RxItem { id: string; name: string; strength: string; form: string; dose: string; days: number; quantity: string; restricted: boolean }
export interface Offer {
  id: string; status: string; distance_km: number; total_price: number | null; note: string;
  shop: { id: string; name: string; pincode: string | null; hours: string; lat: number | null; lng: number | null };
  available: Record<string, boolean>; available_count: number; all_available: boolean; responded_at: string | null;
}
export interface Prescription {
  id: string; appointment_id: string; created_at: string; diagnosis_note: string; advice: string; items: RxItem[];
  has_file: boolean; radius_km: number; next_radius_km: number | null;
  doctor: { id: string; name: string; facility: string; registration_no: string; qualification: string; city: string; address: string | null };
  mode: 'in_person' | 'video';
  patient_name: string; patient_age: number | null;
  shops_reached?: number; offers?: Offer[]; order_id?: string | null;
}
export interface ShopRequest {
  id: string; status: 'pending' | 'responded' | 'declined' | 'chosen' | 'closed'; distance_km: number; created_at: string;
  responded_at: string | null; total_price: number | null; note: string; available: Record<string, boolean>;
  patient: string; area: string; doctor: string; rx_created_at: string; items: RxItem[];
}
export type OrderStatus = 'placed' | 'ready' | 'out_for_delivery' | 'completed' | 'cancelled';
export interface Order {
  id: string; mode: 'pickup' | 'delivery'; status: OrderStatus; created_at: string; completed_at: string | null;
  medicine_total: number | null; delivery_fee: number; payment: 'cash' | 'upi'; prescription_id: string;
  shop: { name: string; pincode: string | null; lat: number | null; lng: number | null; address: string | null; phone: string };
  items: { id: string; name: string; strength: string; quantity: string }[]; item_count: number;
  delivery: null | {
    id: string; status: string; fee: number; distance_km: number; partner: string | null; partner_phone: string | null;
    accepted_at: string | null; picked_at: string | null; delivered_at: string | null;
  };
  pickup_code?: string | null; delivery_code?: string | null;
  patient?: { name: string; phone: string; pincode: string | null };
  drop?: { name: string; phone: string; address: string; lat: number | null; lng: number | null; pincode: string | null };
}
export interface Job {
  id: string; order_id: string; status: string; fee: number; distance_km: number;
  pickup: { shop: string; pincode: string | null; lat: number | null; lng: number | null; km_from_you: number | null };
  drop: { pincode: string | null }; items: number; order?: Order;
}
export interface Jobs { open: Job[]; mine: Job[]; verified: boolean; available: boolean; has_location: boolean }
export interface Earnings {
  total: number; count: number; today: number; week: number;
  recent: { id: string; fee: number; distance_km: number; delivered_at: string; shop: string }[];
}
export interface ChatMessage { id: number; body: string; mine: boolean; created_at: string }
export interface Applicant {
  id: string; role: Role; name: string; phone: string; pincode: string | null; address: string | null; created_at: string;
  verified: boolean; active: boolean; verify_note: string; check: string; details?: Record<string, string | number | null>;
}
export interface AdminStats {
  users: Partial<Record<Role, number>>; pending: number; appointments_week: number; prescriptions_week: number;
  orders_week: number; deliveries_done: number; orders_open: number;
}
export interface AuditEntry { at: string; actor: string; action: string; entity: string; entity_id: string }
export interface Notice { id: string; kind: string; data: Record<string, any>; link: string; read: boolean; created_at: string }

export class ApiError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail);
  }
}

type Opts = { method?: string; body?: unknown; form?: FormData; signal?: AbortSignal };

export async function api<T = any>(path: string, { method, body, form, signal }: Opts = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method: method ?? (body !== undefined || form ? 'POST' : 'GET'),
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
      credentials: 'same-origin',
      cache: 'no-store',
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError(0, 'offline');
  }
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const d = (data as any)?.detail;
    throw new ApiError(res.status, typeof d === 'string' ? d : Array.isArray(d) ? d.map((x: any) => x.msg).join('; ') : res.statusText);
  }
  return data as T;
}

/** Same pricing rule as services/api/app/geo.py, for showing an estimate before ordering. */
export const deliveryFee = (km: number) => Math.round(20 + 8 * Math.max(km, 0.5));

export const mapsUrl = (lat?: number | null, lng?: number | null) =>
  lat != null && lng != null ? `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}` : null;

export const ROLE_HOME: Record<Role, string> = { patient: '/patient', doctor: '/doctor', shop: '/shop', partner: '/partner', admin: '/admin' };

/** Sign-in methods this server offers (GET /v1/auth/providers). */
export interface Providers { password: boolean; otp: boolean; otp_channel: string; otp_dev: boolean; google_client_id: string | null }
/** Reply of POST /v1/auth/otp. dev_code is only sent by a local test server. */
export interface OtpSent { sent: boolean; channel: string; expires_in: number; dev_code?: string }
export type GoogleReply = { status: 'logged_in'; me: Me } | { status: 'needs_signup'; ticket: string; name: string; email: string | null };

/** A question or complaint sent to the MediMirror team (Support page or Help in the app). */
export interface Ticket {
  id: string; name: string; contact: string; category: string; message: string; status: 'open' | 'answered' | 'closed';
  reply: string; created_at: string; updated_at: string | null;
}
export const TICKET_STATUS = ['open', 'answered', 'closed'] as const;
