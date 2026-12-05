// Yet Another Try To Make JavaScript Better

// document
const doc = document;
const redirectTo = (href) => (window.location.href = href);

// window
const win = window;


// navigator
const nav = navigator;
const clipboard = navigator.clipboard;

// get element
const getByID = (id) => document.getElementById(id);
const getByClass = (className) => document.getElementsByClassName(className);
const querySelect = (selector) => document.querySelector(selector);
const querySelectAll = (selector) => document.querySelectorAll(selector);

// create element
const newElement = (element) => document.createElement(element);
const addElement = (element) => document.body.appendChild(element);

// event
const addEvent = (...args) => document.addEventListener(...args);

// debug
const log = (...args) => console.log(...args);
const info = (...args) => console.info(...args);
const errorStd = (...args) => console.error(...args);

const error = (error) => {
    console.error(error);
    window.alert("New Error: " + error);
};

// download
function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);

    const downloadLink = document.createElement("a");
    downloadLink.href = url;
    downloadLink.download = filename;
    downloadLink.click();

    URL.revokeObjectURL(url);
}

function downloadURL(url, filename) {
    const downloadLink = document.createElement("a");
    downloadLink.href = url;
    downloadLink.download = filename;
    downloadLink.click();
}