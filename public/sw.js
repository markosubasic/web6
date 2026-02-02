var STATIC_CACHE = "static-v3";
var DYNAMIC_CACHE = "dynamic-v3";

var APP_SHELL = [
  "/",
  "/index.html",
  "/style.css",
  "/app.js",
  "/manifest.json",
  "/offline.html",
  "/404.html",
  "/icons/icon-192.png",
  "/icons/icon-512.png"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(STATIC_CACHE).then(function (cache) {
      return cache.addAll(APP_SHELL);
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.map(function (key) {
          if (key !== STATIC_CACHE && key !== DYNAMIC_CACHE) {
            return caches.delete(key);
          }
        })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

self.addEventListener("fetch", function (event) {
  var url = new URL(event.request.url);

  if (event.request.method !== "GET") return;
  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.pathname.startsWith("/api/")) return;

  if (APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(event.request).then(function (cached) {
        return cached || fetch(event.request);
      })
    );
    return;
  }

  event.respondWith(
    fetch(event.request)
      .then(function (response) {
        if (response.status === 404) {
          return caches.match("/404.html");
        }
        var cloned = response.clone();
        caches.open(DYNAMIC_CACHE).then(function (cache) {
          cache.put(event.request, cloned);
        });
        return response;
      })
      .catch(function () {
        return caches.match(event.request).then(function (cached) {
          return cached || caches.match("/offline.html");
        });
      })
  );
});

self.addEventListener("sync", function (event) {
  if (event.tag === "sync-notes") {
    event.waitUntil(syncPendingDeletes());
  }
});

function syncPendingDeletes() {
  return openDB().then(function (db) {
    return getAllNotes(db).then(function (notes) {
      var pending = notes.filter(function (n) { return n.pendingDelete; });
      var chain = Promise.resolve();

      pending.forEach(function (note) {
        chain = chain.then(function () {
          return deleteNoteFromDB(db, note.id);
        });
      });

      return chain.then(function () {
        if (pending.length > 0) {
          return fetch("/api/push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: "Voice Notes",
              body: pending.length + " biljeska obrisana nakon sinkronizacije."
            })
          }).catch(function () {});
        }
      });
    });
  });
}

function openDB() {
  return new Promise(function (resolve, reject) {
    var request = indexedDB.open("voice-notes-db", 1);
    request.onupgradeneeded = function (e) {
      var db = e.target.result;
      if (!db.objectStoreNames.contains("notes")) {
        db.createObjectStore("notes", { keyPath: "id" });
      }
    };
    request.onsuccess = function (e) { resolve(e.target.result); };
    request.onerror = function (e) { reject(e.target.error); };
  });
}

function getAllNotes(db) {
  return new Promise(function (resolve, reject) {
    var tx = db.transaction("notes", "readonly");
    var req = tx.objectStore("notes").getAll();
    req.onsuccess = function () { resolve(req.result); };
    req.onerror = function () { reject(req.error); };
  });
}

function deleteNoteFromDB(db, id) {
  return new Promise(function (resolve, reject) {
    var tx = db.transaction("notes", "readwrite");
    var req = tx.objectStore("notes").delete(id);
    req.onsuccess = function () { resolve(); };
    req.onerror = function () { reject(req.error); };
  });
}

self.addEventListener("push", function (event) {
  var data = { title: "Voice Notes", body: "Imate novu obavijest." };
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data.body = event.data.text();
    }
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      icon: "/icons/icon-192.png"
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(clients.openWindow("/"));
});
