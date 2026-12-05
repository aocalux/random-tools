// <script src="https://static.aocalux.com/yattmjsb.js"></script>;

getByID("test").textContent = "hi";

log("hi", "no");

const body = querySelect("body");
const p = newElement("p");
p.textContent = "hi hi";
addElement(p);

addElement(newElement("div")).appendChild(p);

addEvent("DOMContentLoaded", () => {
    log("event");
});

doc.title = "hi";

// win.location.href = "";
// win.location.reload();
// redirectTo("https://google.de")

info("info");
errorStd("erros");

// error("error");

// let user = win.prompt("Nutzername");
// getByID("test").textContent = "Hi, " + user;

// downloadBlob(new Blob(["hi"]), "hi.txt");
// downloadURL("", "test.html");

log("useragent: " + nav.userAgent)
log("vendoer: " + nav.vendor);
log("platform: " + nav.platform);
log("appCodeName: " + nav.appCodeName);
log("language: " + nav.language);
log("onLine: " + nav.onLine);
log("appName: " + nav.appName);
log("appVersion: " + nav.appVersion);
log("clipboard: " + nav.clipboard);
log("doNotTrack: " + nav.doNotTrack);
log("credentials: " + nav.credentials);
log("geolocation: " + nav.geolocation);
log("login: " + nav.login);
log("permissions: " + nav.permissions);
log("product: " + nav.product);
log("productSub: " + nav.productSub);