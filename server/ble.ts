import crypto from 'node:crypto';
import type { BleDevice, BleStatus, PinCheck, RobotAssembly, StagedBleItem } from './types.ts';

const MOCK_DEVICE_ID = 'mock-pi0';
const MOCK_DEVICE_NAME = 'Mock NinjaRobotPi0 (Offline Rehearsal)';
export const DEMO_SPIDER_DEVICE_ID = 'demo-ninja-spider';
export const DEMO_SPIDER_DEVICE_NAME = 'Ninja Spider';
const MOCK_PINS = new Set([20, 21, 22, 23, 24, 25, 26, 27]);

export class MockBleManager {
  mode: 'mock' | 'ble' = 'mock';
  connected = false;
  deviceId: string | null = null;
  deviceName: string | null = null;
  robotInfo: Record<string, unknown> | null = null;
  pinCheck: PinCheck = { compatible: true, missing_pins: [], collisions: [] };
  executionStatus = 'idle';
  logs: string[] = ['Offline mock rehearsal adapter ready (Web runtime)'];
  private stagedItems: StagedBleItem[] = [];

  private appendLog(msg: string): void {
    this.logs.push(msg);
    if (this.logs.length > 60) this.logs = this.logs.slice(-60);
  }

  statusDict(): BleStatus {
    return {
      mode: this.mode,
      connected: this.connected,
      device_id: this.deviceId,
      device_name: this.deviceName,
      robot_info: this.robotInfo,
      pin_check: { ...this.pinCheck },
      execution_status: this.executionStatus,
      logs: [...this.logs],
    };
  }

  scan(demoMode = false): BleDevice[] {
    const devices: BleDevice[] = [
      {
        id: MOCK_DEVICE_ID,
        name: MOCK_DEVICE_NAME,
        is_mock: true,
        rssi: -42,
      },
    ];
    if (demoMode) {
      devices.push({
        id: DEMO_SPIDER_DEVICE_ID,
        name: DEMO_SPIDER_DEVICE_NAME,
        address: 'B8:27:EB:4A:9C:12',
        is_mock: false,
        rssi: -38,
      });
      this.appendLog('Scanned BLE (Demo) · Discovered "Ninja Spider" (B8:27:EB:4A:9C:12, RSSI −38 dBm)');
    } else {
      this.appendLog('Scanned BLE · Found Mock NinjaRobotPi0 rehearsal adapter');
    }
    return devices;
  }

  connect(deviceId: string, requiredPins: Set<number>): BleStatus {
    const isDemoSpider = deviceId === DEMO_SPIDER_DEVICE_ID;
    if (deviceId !== MOCK_DEVICE_ID && !isDemoSpider) {
      throw new Error(
        `Device '${deviceId}' unavailable in browser/cloud runtime. Select '${MOCK_DEVICE_ID}' for rehearsal.`,
      );
    }
    const missing = [...requiredPins].filter((p) => !MOCK_PINS.has(p)).sort((a, b) => a - b);
    this.mode = isDemoSpider ? 'ble' : 'mock';
    this.connected = true;
    this.deviceId = deviceId;
    this.deviceName = isDemoSpider ? DEMO_SPIDER_DEVICE_NAME : MOCK_DEVICE_NAME;
    this.robotInfo = isDemoSpider
      ? {
          name: DEMO_SPIDER_DEVICE_NAME,
          model: 'Pi0 Spider Custom (8-Servo)',
          firmware: 'pi0-ble-2.1-demo',
          servos: [...MOCK_PINS],
          simulated_demo: true,
        }
      : {
          name: 'Mock NinjaRobotPi0',
          firmware: 'rehearsal-1.0',
          servos: [...MOCK_PINS],
        };
    this.pinCheck = { compatible: missing.length === 0, missing_pins: missing, collisions: [] };
    this.executionStatus = 'ready';
    this.appendLog(
      isDemoSpider
        ? `Connected to ${DEMO_SPIDER_DEVICE_NAME} (BLE · 8 servos GPIO 20–27 verified)`
        : `Connected to ${MOCK_DEVICE_NAME}`,
    );
    return this.statusDict();
  }

  disconnect(): BleStatus {
    const prevName = this.deviceName;
    this.mode = 'mock';
    this.connected = false;
    this.deviceId = null;
    this.deviceName = null;
    this.robotInfo = null;
    this.executionStatus = 'idle';
    this.appendLog(prevName ? `Disconnected from ${prevName}` : 'Disconnected from BLE device');
    return this.statusDict();
  }

  mirrorPose(movesDeg: Record<number, number>, assembly: RobotAssembly): BleStatus {
    if (!this.connected) {
      throw new Error('Not connected to a robot. Connect a device first.');
    }
    const servoByPin = new Map(assembly.servos.map((s) => [s.gpio_pin, s]));
    for (const [pinStr, deg] of Object.entries(movesDeg)) {
      const pin = Number(pinStr);
      const s = servoByPin.get(pin);
      if (!s) throw new Error(`Mirror pin GPIO ${pin} not in active assembly.`);
      const lo = s.cal_180?.angle_min_deg ?? -90;
      const hi = s.cal_180?.angle_max_deg ?? 90;
      if (deg < lo || deg > hi) {
        throw new Error(`Mirror angle ${deg}° on GPIO ${pin} outside [${lo}, ${hi}].`);
      }
    }
    this.executionStatus = 'mirroring';
    const target = this.deviceId === DEMO_SPIDER_DEVICE_ID ? DEMO_SPIDER_DEVICE_NAME : 'mock-pi0';
    this.appendLog(`Mirrored ${Object.keys(movesDeg).length} servo target(s) to ${target}`);
    return this.statusDict();
  }

  async runLockstep(opts: {
    movementId: string;
    userConfirmed: boolean;
    startPlayback: () => Promise<void>;
  }): Promise<BleStatus & { ok: boolean }> {
    if (!opts.userConfirmed) {
      throw new Error('Human confirmation (user_confirmed=true) is required before running.');
    }
    if (!this.connected) {
      throw new Error('Not connected to a robot. Connect a device first.');
    }
    this.executionStatus = 'running';
    const isDemoSpider = this.deviceId === DEMO_SPIDER_DEVICE_ID;
    this.appendLog(
      isDemoSpider
        ? `Lockstep BLE sync running '${opts.movementId}' on ${DEMO_SPIDER_DEVICE_NAME}`
        : `Mock rehearsal lockstep run: '${opts.movementId}' (evidence unchanged)`,
    );
    await opts.startPlayback();
    this.executionStatus = 'completed';
    return { ...this.statusDict(), ok: true };
  }

  stop(): BleStatus {
    this.executionStatus = 'stopped';
    const target = this.deviceName ?? 'actuators';
    this.appendLog(`E-STOP dispatched to ${target} · All actuators halted`);
    return this.statusDict();
  }

  saveAction(actionName: string, userConfirmed: boolean): BleStatus & { acknowledged: boolean } {
    if (!userConfirmed) {
      throw new Error('Human confirmation (user_confirmed=true) is required for save_action.');
    }
    if (!this.connected) {
      throw new Error('Not connected to a robot. Connect a device first.');
    }
    this.executionStatus = 'saved';
    const isDemoSpider = this.deviceId === DEMO_SPIDER_DEVICE_ID;
    this.appendLog(
      isDemoSpider
        ? `Uploaded action '${actionName}' to ${DEMO_SPIDER_DEVICE_NAME} NinjaAgent over BLE`
        : `Mock saved action '${actionName}' (rehearsal only; not deployed to hardware)`,
    );
    return { ...this.statusDict(), acknowledged: true };
  }

  chat(text: string): { ok: boolean; reply: string; stock_pi0_note: string } {
    if (!this.connected) {
      throw new Error('Connect a BLE device before sending chat messages.');
    }
    this.appendLog(`Chat → "${text}"`);
    const isDemoSpider = this.deviceId === DEMO_SPIDER_DEVICE_ID;
    if (isDemoSpider) {
      return {
        ok: true,
        reply: `Ninja Spider ready! Received "${text}" — 8 MG90S servos (GPIO 20–27) synchronized and standing by.`,
        stock_pi0_note: 'Simulated Ninja Spider BLE session (Tutorial Demo environment).',
      };
    }
    return {
      ok: true,
      reply: `Mock Pi0 received: "${text}"`,
      stock_pi0_note: 'Offline mock rehearsal adapter active.',
    };
  }

  listStaged(): StagedBleItem[] {
    return [...this.stagedItems];
  }

  getStaged(id: string): StagedBleItem | undefined {
    return this.stagedItems.find((i) => i.id === id);
  }

  updateStagedStatus(
    id: string,
    status: StagedBleItem['status'],
  ): StagedBleItem | undefined {
    const item = this.stagedItems.find((i) => i.id === id);
    if (!item) return undefined;
    item.status = status;
    return { ...item };
  }

  stageItem(
    kind: StagedBleItem['kind'],
    profileId: string,
    movementId: string,
    actionName: string | null = null,
    overwrite = false,
  ): StagedBleItem {
    const item: StagedBleItem = {
      id: crypto.randomUUID(),
      kind,
      profile_id: profileId,
      movement_id: movementId,
      action_name: actionName,
      overwrite,
      status: 'awaiting_human_confirmation',
      created_at: new Date().toISOString(),
    };
    this.stagedItems.push(item);
    return item;
  }
}
