import {Native} from "@t2penbix99wcoxkv3a4g/photino-net-utils";
import type {DeviceEntry} from "../types";

export interface ForwardInfo {
    deviceId: string;
    deviceName: string;
    /** Port this device accepts pairing and forwarded URLs on. */
    port: number;
    /** Addresses this device can be reached at on the local network. */
    addresses: string[];
    /** True when the listener and discovery are switched on. */
    enabled: boolean;
    /** True when the listener is actually bound right now. */
    listening: boolean;
    /** This device's Ed25519 public key, base64. */
    publicKey: string;
}

const OFFLINE: ForwardInfo = {
    deviceId: "",
    deviceName: "",
    port: 0,
    addresses: [],
    enabled: false,
    listening: false,
    publicKey: "",
};

/** Describes how this device can be reached, for the settings panel. */
export async function getForwardInfo(): Promise<ForwardInfo> {
    if (!Native.available) return OFFLINE;

    return await Native.request<ForwardInfo>("forward.info");
}

/** Sends a URL to another device, where it opens in the inspection popup. */
export async function forwardUrl(url: string, deviceId: string): Promise<void> {
    await Native.request("forward.send", {url, deviceId});
}

/** Body of `forward.presence`: ids of the paired devices that answer right now. */
export interface DevicePresence {
    online: string[];
}

/**
 * Which paired devices answer right now. An outdated answer is followed by a fresh check, which
 * arrives as a `forward.presence` event.
 */
export async function getDevicePresence(): Promise<Set<string>> {
    if (!Native.available) return new Set();

    const presence = await Native.request<DevicePresence>("forward.presence");
    return new Set(presence.online ?? []);
}

/** Starts broadcasting discovery queries; results arrive as `forward.discovered` events. */
export function startDiscovery(): void {
    Native.send({type: "forward.discoverStart"});
}

export function stopDiscovery(): void {
    Native.send({type: "forward.discoverStop"});
}

/** Asks to pair with a device; progress arrives as `forward.pairState` events. */
export function pairWith(host: string, port: number): void {
    Native.send({type: "forward.pair", payload: {host, port}});
}

/** Answers an incoming pairing request. */
export function respondToPairing(requestId: string, accept: boolean): void {
    Native.send({type: "forward.pairRespond", payload: {requestId, accept}});
}

/** Reads a pairing request that is still waiting, in case its event was pushed before the page mounted. */
export async function pendingPairing(): Promise<PairRequestEvent | null> {
    if (!Native.available) return null;

    return (await Native.request<PairRequestEvent | null>("forward.pendingPairing")) ?? null;
}

/** Forgets a paired device. */
export function removeDevice(deviceId: string): void {
    Native.send({type: "forward.remove", payload: {deviceId}});
}

/**
 * Adds an extra address (host name or IP) to a paired device. It shares the device's port and is
 * tried in order after the paired address when a URL is forwarded. Rejects when the address is not
 * a valid host name or IP.
 */
export async function addDeviceAddress(deviceId: string, address: string): Promise<void> {
    await Native.request("forward.addAddress", {deviceId, address});
}

/** Removes an extra address from a paired device. */
export function removeDeviceAddress(deviceId: string, address: string): void {
    Native.send({type: "forward.removeAddress", payload: {deviceId, address}});
}

export type PairState = "code" | "accepted" | "rejected" | "failed";

/** Body of the `forward.pairState` event: progress of a pairing this device started. */
export interface PairStateEvent {
    state: PairState;
    code: string | null;
    device: DeviceEntry | null;
    error: string | null;
}

/** Body of the `forward.pairRequest` event: a peer asking to pair, for the user to confirm. */
export interface PairRequestEvent {
    requestId: string;
    deviceId: string;
    deviceName: string;
    code: string;
}
