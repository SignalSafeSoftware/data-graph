export function downloadFile(
  name: string,
  data: string | Uint8Array,
  mime: string,
) {
  const bytes = typeof data === "string" ? data : Uint8Array.from(data);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
