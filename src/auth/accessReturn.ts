import { uuid } from '../api/workflows';

export function accessReturn(value: unknown): string | undefined {
  const prefix = '/recipient/access/';
  if (typeof value === 'string' && value.startsWith(prefix) && uuid.test(value.slice(prefix.length))) {
    return value;
  }
}
