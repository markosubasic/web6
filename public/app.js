var DB_NAME = "voice-notes-db";
var DB_VERSION = 1;
var STORE_NAME = "notes";

function openDB() {
  return new Promise(function (resolve, reject) {
    var request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = function (e) {
      var db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = function (e) { resolve(e.target.result); };
    request.onerror = function (e) { reject(e.target.error); };
  });
}

function dbGetAll() {
  return openDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readonly");
      var req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  });
}

function dbPut(note) {
  return openDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readwrite");
      var req = tx.objectStore(STORE_NAME).put(note);
      req.onsuccess = function () { resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  });
}

function dbDelete(id) {
  return openDB().then(function (db) {
    return new Promise(function (resolve, reject) {
      var tx = db.transaction(STORE_NAME, "readwrite");
      var req = tx.objectStore(STORE_NAME).delete(id);
      req.onsuccess = function () { resolve(); };
      req.onerror = function () { reject(req.error); };
    });
  });
}

var mediaRecorder = null;
var audioChunks = [];
var isRecording = false;
var micSupported = true;

var recordBtn = document.getElementById("record-btn");
var recordStatus = document.getElementById("record-status");
var notesList = document.getElementById("notes-list");
var emptyState = document.getElementById("empty-state");
var noSupport = document.getElementById("no-support");
var recorderSection = document.getElementById("recorder-section");
var textNoteSection = document.getElementById("text-note-section");
var textNoteInput = document.getElementById("text-note-input");
var saveTextBtn = document.getElementById("save-text-btn");
var installBtn = document.getElementById("install-btn");

function showFallback() {
  micSupported = false;
  noSupport.style.display = "block";
  recorderSection.style.display = "none";
  textNoteSection.style.display = "block";
}

if (
  !navigator.mediaDevices ||
  !navigator.mediaDevices.getUserMedia ||
  typeof MediaRecorder === "undefined"
) {
  showFallback();
}

if (micSupported) {
  recordBtn.addEventListener("click", function () {
    if (!isRecording) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
        mediaRecorder = new MediaRecorder(stream);
        audioChunks = [];

        mediaRecorder.ondataavailable = function (e) {
          if (e.data.size > 0) audioChunks.push(e.data);
        };

        mediaRecorder.onstop = function () {
          var blob = new Blob(audioChunks, { type: "audio/webm" });
          stream.getTracks().forEach(function (t) { t.stop(); });
          var reader = new FileReader();
          reader.onloadend = function () {
            var note = {
              id: Date.now().toString(),
              type: "voice",
              dataUrl: reader.result,
              date: new Date().toISOString(),
              pendingDelete: false
            };
            dbPut(note).then(function () {
              renderNotes();
            }).catch(function () {});
          };
          reader.readAsDataURL(blob);
        };

        mediaRecorder.start();
        isRecording = true;
        recordBtn.classList.add("recording");
        recordStatus.textContent = "Snimanje... Pritisni za stop";
      }).catch(function () {
        showFallback();
      });
    } else {
      mediaRecorder.stop();
      isRecording = false;
      recordBtn.classList.remove("recording");
      recordStatus.textContent = "Pritisni za snimanje";
    }
  });
}

saveTextBtn.addEventListener("click", function () {
  var text = textNoteInput.value.trim();
  if (!text) return;
  var note = {
    id: Date.now().toString(),
    type: "text",
    data: text,
    date: new Date().toISOString(),
    pendingDelete: false
  };
  dbPut(note).then(function () {
    textNoteInput.value = "";
    renderNotes();
  }).catch(function () {});
});

function renderNotes() {
  dbGetAll().then(function (notes) {
    var active = notes.filter(function (n) { return !n.pendingDelete; });
    notesList.innerHTML = "";

    if (active.length === 0) {
      emptyState.style.display = "block";
      return;
    }
    emptyState.style.display = "none";

    active.sort(function (a, b) {
      return new Date(b.date) - new Date(a.date);
    });

    active.forEach(function (note) {
      var card = document.createElement("div");
      card.className = "note-card";

      var info = document.createElement("div");
      info.className = "note-info";

      var title = document.createElement("div");
      title.className = "note-title";
      title.textContent = note.type === "voice" ? "Glasovna biljeska" : "Tekstualna biljeska";

      var dateEl = document.createElement("div");
      dateEl.className = "note-date";
      dateEl.textContent = new Date(note.date).toLocaleString();

      info.appendChild(title);
      info.appendChild(dateEl);

      if (note.type === "text") {
        var preview = document.createElement("div");
        preview.style.cssText = "font-size:0.85rem;color:#bbb;margin-top:0.3rem";
        preview.textContent = note.data.length > 100 ? note.data.substring(0, 100) + "..." : note.data;
        info.appendChild(preview);
      }

      card.appendChild(info);

      if (note.type === "voice" && note.dataUrl) {
        var audioEl = document.createElement("audio");
        audioEl.controls = true;
        audioEl.src = note.dataUrl;
        card.appendChild(audioEl);
      }

      var delBtn = document.createElement("button");
      delBtn.className = "delete-btn";
      delBtn.innerHTML = "&#10005;";
      delBtn.title = "Obrisi";
      delBtn.addEventListener("click", (function (id) {
        return function () { deleteNote(id); };
      })(note.id));
      card.appendChild(delBtn);

      notesList.appendChild(card);
    });
  }).catch(function () {});
}

function deleteNote(id) {
  if (navigator.onLine) {
    dbDelete(id).then(function () {
      renderNotes();
    }).catch(function () {});
  } else {
    dbGetAll().then(function (notes) {
      var note = notes.find(function (n) { return n.id === id; });
      if (note) {
        note.pendingDelete = true;
        return dbPut(note);
      }
    }).then(function () {
      renderNotes();
      if ("serviceWorker" in navigator && "SyncManager" in window) {
        navigator.serviceWorker.ready.then(function (reg) {
          return reg.sync.register("sync-notes");
        }).catch(function () {});
      }
    }).catch(function () {});
  }
}

function subscribePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;

  navigator.serviceWorker.ready.then(function (reg) {
    return reg.pushManager.getSubscription().then(function (sub) {
      if (sub) return sub;
      return fetch("/api/vapid-public-key")
        .then(function (r) { return r.json(); })
        .then(function (data) {
          return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(data.publicKey)
          });
        });
    });
  }).then(function (sub) {
    return fetch("/api/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub)
    });
  }).catch(function () {});
}

function urlBase64ToUint8Array(base64String) {
  var padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  var base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  var raw = atob(base64);
  var arr = new Uint8Array(raw.length);
  for (var i = 0; i < raw.length; i++) {
    arr[i] = raw.charCodeAt(i);
  }
  return arr;
}

var deferredPrompt = null;

window.addEventListener("beforeinstallprompt", function (e) {
  e.preventDefault();
  deferredPrompt = e;
  installBtn.style.display = "inline-block";
});

installBtn.addEventListener("click", function () {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  deferredPrompt.userChoice.then(function (result) {
    if (result.outcome === "accepted") {
      installBtn.style.display = "none";
    }
    deferredPrompt = null;
  });
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then(function () {
    subscribePush();
  }).catch(function () {});
}

renderNotes();
