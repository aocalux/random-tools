// The hidden editor is a convenience feature, not an access-control boundary.
$("preludeCancel").onclick = () => $("preludeDialog").close();
$("preludeSave").onclick = () => {
  prelude = $("preludeCode").value;
  $("preludeDialog").close();
};
// Encode UTF-8 bytes as URL-safe Base64, without padding.
function encodePrelude(source) {
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}
function decodePrelude(encoded) {
  if (!/^[A-Za-z0-9_-]*$/.test(encoded)) throw new Error("Invalid Base64");
  const binary = atob(encoded.replace(/-/g, "+").replace(/_/g, "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(
    Uint8Array.from(binary, (c) => c.charCodeAt(0)),
  );
}
// Share only the prelude, never the project or its files.
$("preludeLink").onclick = async () => {
  const source = $("preludeCode").value;
  const url = new URL(location.href);
  url.hash = "prelude=" + encodePrelude(source);
  try {
    await navigator.clipboard.writeText(url.href);
  } catch {
    prompt("Prelude-Link kopieren:", url.href);
    return;
  }
  $("preludeLink").textContent = "Kopiert";
  setTimeout(
    () => ($("preludeLink").textContent = "Prelude-Link kopieren"),
    1500,
  );
};
function loadPreludeLink() {
  if (!location.hash.startsWith("#prelude=")) return;
  try {
    prelude = decodePrelude(location.hash.slice(9));
  } catch {
    log("error", "Ungültiger Prelude-Link.");
  }
}
function openPrelude() {
  $("preludeCode").value = prelude;
  $("preludeDialog").showModal();
  $("preludeCode").focus();
}
$("help").onclick = () => $("info").showModal();
$("close").onclick = () => $("info").close();
$("clear").onclick = () => output.replaceChildren();
