import { generateDeviceKey } from "./device-key.ts";

export interface DeviceKeyScope {
  deploymentId: string;
  userId: string;
  keyId: string;
}

const storeName = "keys";

function storageKey(scope: DeviceKeyScope): string[] {
  const parts = [scope.deploymentId, scope.userId, scope.keyId];
  const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  if (!parts.every(part => typeof part === "string" && uuid4.test(part))) {
    throw new TypeError("Invalid device key scope");
  }
  return parts;
}

function openStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("ciphertrace-device-keys", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

async function transact<T>(mode: IDBTransactionMode, operation: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const database = await openStore();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error("Device key transaction aborted"));
    });
  } finally {
    database.close();
  }
}

/** Call only during explicit enrolment. A second enrolment cannot replace the existing key. */
export async function createStoredDeviceKey(scope: DeviceKeyScope): Promise<CryptoKeyPair> {
  const pair = await generateDeviceKey();
  await storeDeviceKey(scope, pair);
  return pair;
}

export async function storeDeviceKey(scope: DeviceKeyScope, pair: CryptoKeyPair): Promise<void> {
  await transact("readwrite", store => store.add(pair, storageKey(scope)));
}

export async function loadDeviceKey(scope: DeviceKeyScope): Promise<CryptoKeyPair | undefined> {
  const id = storageKey(scope);
  const pair: CryptoKeyPair | undefined = await transact("readonly", store => store.get(id));
  if (pair !== undefined && (pair.privateKey?.type !== "private" || pair.privateKey.extractable ||
      pair.privateKey.algorithm.name !== "Ed25519" || !pair.privateKey.usages.includes("sign") ||
      pair.publicKey?.type !== "public" || pair.publicKey.algorithm.name !== "Ed25519")) {
    throw new Error("Invalid stored device key");
  }
  return pair;
}
