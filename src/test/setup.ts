import '@testing-library/jest-dom/vitest';

if (typeof URL.createObjectURL !== 'function') {
  let counter = 0;
  URL.createObjectURL = () => `blob:mock-url-${++counter}`;
  URL.revokeObjectURL = () => {};
}
