export const shots = [
  {
    id: 'manifesto',
    name: 'The manifesto',
    title: 'The shape',
    accent: 'of trust.',
    body: 'CipherTrace encrypts confidential documents and marks each released copy so its access session can be verified.',
    specimen: 'Continuous folded surface',
    note: 'Trefoil · Woven lamina',
    tag: 'The anatomy of digital trust',
  },
  {
    id: 'document',
    name: 'The problem',
    title: 'A copy leaves',
    accent: 'the fold.',
    body: 'A document can leave its authorised path. Once copies circulate, their origin becomes difficult to establish.',
    specimen: 'Separated lamina',
    note: 'Origin unresolved',
    tag: 'Confidentiality after access',
  },
  {
    id: 'encryption',
    name: 'Encryption',
    title: 'Encryption seals',
    accent: 'the original.',
    body: 'AES-256-GCM seals each document under a fresh key. Once opened, the copy needs a separate record of its origin.',
    specimen: 'Folded ciphertext study',
    note: 'AES-256-GCM',
    tag: 'Document protection',
  },
  {
    id: 'authorities',
    name: 'Distributed trust',
    title: 'Three hold.',
    accent: 'Two must agree.',
    body: 'Three authorities hold separate shares. Reconstruction requires two of them inside the protected processor.',
    specimen: 'Three independent windings',
    note: 'Shamir · 2 of 3',
    tag: 'Distributed authority',
  },
  {
    id: 'gates',
    name: 'Authorisation',
    title: 'First, verify',
    accent: 'the request.',
    body: 'The recipient signs a fresh request. Once its authorisation is confirmed on the ledger, two authorities check the current policy and release shares only to the approved processor.',
    specimen: 'Request aligned with the first rim',
    note: 'Gate 1 · Permission to release shares',
    tag: 'The first gate',
  },
  {
    id: 'processing',
    name: 'Protected processing',
    title: 'Reconstruct.',
    accent: 'Then imprint.',
    body: 'The isolated processor rebuilds the document key, verifies the encryption tag and marks the decrypted pages with a fingerprint unique to this session.',
    specimen: 'Reconstruction inside the boundary',
    note: 'HMAC-SHA256',
    tag: 'Inside the processor',
  },
  {
    id: 'completion',
    name: 'Verified release',
    title: 'Then, verify',
    accent: 'the receipt.',
    body: 'The processor signs a receipt for the marked output. Delivery requires a confirmed ledger commitment and a fresh check of the caller, licence and policy.',
    specimen: 'Release plane · Signed completion',
    note: 'Gate 2 · Permission to deliver',
    tag: 'The second gate',
  },
  {
    id: 'ledger',
    name: 'Evidence ledger',
    title: 'A record you',
    accent: 'can check.',
    body: 'Linked commitments record the request and its completion. Documents and keys stay off-chain. The local prototype ledger depends on its host.',
    specimen: 'Stacked commitment surfaces',
    note: 'Hash commitments',
    tag: 'The evidence record',
  },
  {
    id: 'forensics',
    name: 'Forensic verification',
    title: 'A partial trace.',
    accent: 'An open question.',
    body: 'A verifier compares content, signatures and ledger evidence. An exact copy can be associated with a session. A partial mark remains inconclusive in this prototype. Even an exact match identifies a session, never the person who shared it.',
    specimen: 'Candidate / reference comparison',
    note: 'Candidate · Inconclusive',
    tag: 'Independent verification',
  },
  {
    id: 'identity',
    name: 'CipherTrace',
    title: 'Trust should be',
    accent: 'verifiable.',
    body: 'Follow the evidence from a signed request to a marked document, and from a recovered copy back to its session.',
    specimen: 'CipherTrace monogram',
    note: 'Identity study',
    tag: 'The anatomy of digital trust',
  },
];

export const chapters = [
  { name: 'Manifesto', shots: [0] },
  { name: 'After access', shots: [1, 2] },
  { name: 'Distributed trust', shots: [3] },
  { name: 'Accountable decryption', shots: [4, 5, 6] },
  { name: 'Forensic evidence', shots: [7, 8] },
  { name: 'CipherTrace', shots: [9] },
];

export const shotAction: Record<number, string> = {
  1: 'Separate',
  2: 'Seal',
  4: 'Gate 1',
  5: 'Reconstruct',
  6: 'Gate 2',
  7: 'Commit',
  8: 'Compare',
};

export function captionAt(progress: number, shot: number) {
  if (progress >= 3.15 && progress < 3.7)
    return 'Signed request enters the authorisation rim';
  if (progress >= 3.7 && progress < 3.97)
    return 'Check signature, fresh nonce and permissions';
  if (progress >= 3.97 && progress < 4.12)
    return 'Gate 1 · Request commitment confirmed';
  if (progress >= 4.12 && progress < 4.58)
    return 'Two authorised shares converge';
  if (progress >= 4.58 && progress < 4.8)
    return 'Key reconstructed · Decrypt and verify tag';
  if (progress >= 4.8 && progress < 5.18)
    return 'Session fingerprint embedded in the pages';
  if (progress >= 5.18 && progress < 5.97)
    return 'Signed receipt · Marked output held';
  if (progress >= 5.97 && progress < 6.11)
    return 'Gate 2 · Completion commitment confirmed';
  if (progress >= 6.11 && progress < 6.49)
    return 'Access rechecked · Marked output released';
  if (progress >= 7.33 && progress < 7.6)
    return 'Recover surviving fingerprint segments';
  if (progress >= 7.6 && progress < 7.76)
    return 'Compare content with the recorded output';
  if (progress >= 7.76 && progress < 7.89)
    return 'Verify the processor signature';
  if (progress >= 7.89 && progress < 8.0)
    return 'Compare the signed ledger commitment';
  if (progress >= 8.0 && progress < 8.45)
    return 'Partial candidate · Session link inconclusive';
  return shots[shot].specimen;
}
