export function rowAccessories(version?: string, folder?: string): { text: string }[] | undefined {
  const accessories = [];
  if (version) accessories.push({ text: version });
  if (version && folder) accessories.push({ text: "|" });
  if (folder) accessories.push({ text: folder });
  return accessories.length > 0 ? accessories : undefined;
}
