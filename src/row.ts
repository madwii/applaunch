export function rowAccessories(
  version?: string,
  architecture?: string,
  folder?: string,
): { text: string }[] | undefined {
  const parts = [version, architecture, folder].filter((part): part is string => !!part);
  if (parts.length === 0) return undefined;
  const accessories: { text: string }[] = [];
  for (const part of parts) {
    if (accessories.length > 0) accessories.push({ text: "|" });
    accessories.push({ text: part });
  }
  return accessories;
}
