/** Runs `fn` only while the form instance that created the request is still mounted. A late completion never touches a newer form. */
export function onlyWhileMounted(isMounted: () => boolean, fn: () => void): () => void {
  return () => { if (isMounted()) fn(); };
}
