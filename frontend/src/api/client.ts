import type {
  BleDevice,
  BleStatus,
  ChatResponse,
  CompileResponse,
  ExportPi0Response,
  HealthResponse,
  Movement,
  MovementRef,
  NewProjectResponse,
  PackageImportResponse,
  PresetDetail,
  PresetsResponse,
  RobotAssembly,
  SimAction,
  SimMode,
  SimStatusSnapshot,
  StagedBleItem,
  ValidateResponse,
} from './types';

/** Raised for any non-2xx response; carries the backend's `message`/`detail` when present. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;
  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function parseError(res: Response): Promise<ApiError> {
  let message = `${res.status} ${res.statusText}`;
  let code: string | null = null;
  try {
    const body = await res.json();
    const detail = body?.detail ?? body;
    if (typeof detail === 'string') message = detail;
    else if (detail?.message) message = String(detail.message);
    else if (Array.isArray(detail)) message = detail.map((d) => d?.msg ?? String(d)).join('; ');
    code = detail?.code ?? null;
  } catch {
    /* body was not JSON */
  }
  return new ApiError(res.status, message, code);
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError(0, 'Motion Lab server is not reachable. Start it with ./run.sh and reload.');
  }
  if (!res.ok) throw await parseError(res);
  return (await res.json()) as T;
}

const get = <T>(path: string) => request<T>(path);
const post = <T>(path: string, body?: unknown) =>
  request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const q = encodeURIComponent;

export const api = {
  health: () => get<HealthResponse>('/api/health'),
  presets: () => get<PresetsResponse>('/api/presets'),
  preset: (profileId: string) => get<PresetDetail>(`/api/presets/${q(profileId)}`),

  validate: (assembly: RobotAssembly) => post<ValidateResponse>('/api/builder/validate', assembly),
  compile: (assembly: RobotAssembly, target?: 'demo') =>
    post<CompileResponse>(target === 'demo' ? '/api/builder/compile?target=demo' : '/api/builder/compile', assembly),

  movements: (profileId: string) =>
    get<{ movements: MovementRef[] }>(`/api/movements?profile_id=${q(profileId)}`),
  movement: (movementId: string, profileId: string) =>
    get<Movement>(`/api/movements/${q(movementId)}?profile_id=${q(profileId)}`),
  saveMovement: (m: Omit<Movement, 'duration_ms' | 'evidence' | 'status'>) => post<Movement>('/api/movements', m),

  projectNew: (projectName?: string) =>
    post<NewProjectResponse>('/api/project/new', { project_name: projectName ?? 'First Project' }),

  simLoad: (profileId: string, movementId: string | null) =>
    post<SimStatusSnapshot>('/api/sim/load', { profile_id: profileId, movement_id: movementId }),
  simPreview: (targets: Record<string, number>) =>
    post<SimStatusSnapshot>('/api/sim/preview', { gpio_targets_deg: targets }),
  simControl: (action: SimAction, mode: SimMode) =>
    post<SimStatusSnapshot>('/api/sim/control', { action, mode }),
  simStatus: () => get<SimStatusSnapshot>('/api/sim/status'),

  exportPi0: (profileId: string, movementId: string, confirm360: boolean) =>
    post<ExportPi0Response>('/api/export/pi0', {
      profile_id: profileId,
      movement_id: movementId,
      confirm_360_calibrated: confirm360,
    }),

  async exportPackage(body: {
    project_name: string;
    profile_id?: string | null;
    assembly?: RobotAssembly | null;
    movement_ids?: string[] | null;
    preview_png_base64: string | null;
  }): Promise<Blob> {
    let res: Response;
    try {
      res = await fetch('/api/package/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, 'Motion Lab server is not reachable. Start it with ./run.sh and reload.');
    }
    if (!res.ok) throw await parseError(res);
    return res.blob();
  },
  importPackage: (file: File) => {
    const form = new FormData();
    form.append('file', file);
    return request<PackageImportResponse>('/api/package/import', { method: 'POST', body: form });
  },

  bleStatus: () => get<BleStatus>('/api/ble/status'),
  bleScan: (demoMode?: boolean) =>
    post<{ devices: BleDevice[] } | BleDevice[]>('/api/ble/scan', demoMode ? { demo_mode: true } : undefined),
  bleConnect: (deviceId: string) => post<BleStatus>('/api/ble/connect', { device_id: deviceId }),
  bleDisconnect: () => post<BleStatus>('/api/ble/disconnect'),
  bleRun: (profileId: string, movementId: string) =>
    post<BleStatus>('/api/ble/run', { profile_id: profileId, movement_id: movementId, user_confirmed: true }),
  bleMirror: (moves: Record<string, number>) => post<BleStatus>('/api/ble/mirror', { moves_deg: moves }),
  bleStop: () => post<BleStatus>('/api/ble/stop'),
  bleSaveAction: (body: {
    action_name: string;
    profile_id: string;
    movement_id: string;
    overwrite: boolean;
  }) => post<BleStatus>('/api/ble/save-action', { ...body, user_confirmed: true }),
  bleChat: (text: string) => post<ChatResponse>('/api/ble/chat', { text }),
  bleStaged: () => get<{ items: StagedBleItem[] }>('/api/ble/staged'),
  bleStagedApprove: (itemId: string) =>
    post<BleStatus>(`/api/ble/staged/${q(itemId)}/approve`, { user_confirmed: true }),
  bleStagedReject: (itemId: string) => post<{ ok: boolean }>(`/api/ble/staged/${q(itemId)}/reject`),
};

/** Normalises `/api/ble/scan` (accepts `{devices: [...]}` or a bare array). */
export function scanDevices(r: { devices: BleDevice[] } | BleDevice[]): BleDevice[] {
  return Array.isArray(r) ? r : (r.devices ?? []);
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** Triggers a browser download for a Blob or text payload. */
export function downloadFile(name: string, data: Blob | string, mime = 'text/plain'): void {
  const blob = typeof data === 'string' ? new Blob([data], { type: mime }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
