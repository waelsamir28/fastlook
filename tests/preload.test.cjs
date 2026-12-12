"use strict";

// Contract test for the secure renderer bridge (electron/preload.cjs):
// asserts the exposed window.fastlock API surface and that every method
// maps to the expected IPC channel.
const test = require("node:test");
const assert = require("node:assert");
const Module = require("module");

const exposed = {};
const calls = [];
const listeners = {};

const electronMock = {
  contextBridge: { exposeInMainWorld: (key, api) => { exposed[key] = api; } },
  ipcRenderer: {
    invoke: (channel, ...args) => { calls.push({ channel, args }); return Promise.resolve(null); },
    on: (channel, cb) => { listeners[channel] = cb; },
  },
};

const origLoad = Module._load;
Module._load = function (request) {
  if (request === "electron") return electronMock;
  return origLoad.apply(this, arguments);
};
try {
  delete require.cache[require.resolve("../electron/preload.cjs")];
  require("../electron/preload.cjs");
} finally {
  Module._load = origLoad;
}

test("preload exposes the fastlock bridge", () => {
  assert.ok(exposed.fastlock, "window.fastlock must be exposed");
});

test("API surface contains every documented method", () => {
  const api = exposed.fastlock;
  const required = [
    "openFile", "openDirectory", "stat", "readText", "readDir", "saveText",
    "archiveEntries", "extractArchiveEntry", "extractArchiveEntries", "checkArchiveIntegrity",
    "parseOffice", "openDefault", "showInFolder", "openDefaultApps", "specialDirs",
    "addRecent", "listRecents", "notify", "checkUpdates", "onOpenPath",
  ];
  for (const m of required) {
    assert.strictEqual(typeof api[m], "function", `${m} must be a function`);
  }
  assert.strictEqual(typeof api.contextMenu, "object");
  assert.strictEqual(typeof api.contextMenu.set, "function");
  assert.strictEqual(typeof api.contextMenu.status, "function");
});

test("methods invoke the correct IPC channels with arguments", async () => {
  const api = exposed.fastlock;
  calls.length = 0;

  await api.stat("C:\\file.txt");
  await api.archiveEntries("C:\\a.zip");
  await api.extractArchiveEntry("C:\\a.zip", "dir/file.txt");
  await api.extractArchiveEntries("C:\\a.7z", ["x.txt"]);
  await api.checkArchiveIntegrity("C:\\a.rar");
  await api.parseOffice("C:\\doc.docx");
  await api.saveText("list.csv", "content");
  await api.notify("title", "body");
  await api.contextMenu.set(true);
  await api.contextMenu.status();
  await api.checkUpdates();
  await api.openDefaultApps();

  const expect = [
    ["fs:stat", ["C:\\file.txt"]],
    ["fs:archiveEntries", ["C:\\a.zip"]],
    ["fs:extractArchiveEntry", ["C:\\a.zip", "dir/file.txt"]],
    ["fs:extractArchiveEntries", ["C:\\a.7z", ["x.txt"]]],
    ["fs:checkArchiveIntegrity", ["C:\\a.rar"]],
    ["office:parse", ["C:\\doc.docx"]],
    ["fs:saveText", ["list.csv", "content"]],
    ["app:notify", ["title", "body"]],
    ["context:set", [true]],
    ["context:status", []],
    ["updates:check", []],
    ["shell:defaultApps", []],
  ];
  assert.strictEqual(calls.length, expect.length);
  expect.forEach(([channel, args], i) => {
    assert.strictEqual(calls[i].channel, channel, `call #${i} channel`);
    assert.deepStrictEqual(calls[i].args, args, `call #${i} args`);
  });
});

test("onOpenPath subscribes to the open-path event", () => {
  const api = exposed.fastlock;
  delete listeners["open-path"];
  let got = null;
  api.onOpenPath((p) => { got = p; });
  assert.ok(listeners["open-path"], "must subscribe to open-path");
  listeners["open-path"]({}, "D:\\some\\file.pdf");
  assert.strictEqual(got, "D:\\some\\file.pdf");
});
