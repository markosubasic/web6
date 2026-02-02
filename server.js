var express = require("express");
var webpush = require("web-push");
var path = require("path");

var app = express();
var PORT = process.env.PORT || 3000;

var VAPID_PUBLIC = "BB7F_67xd0PfPIgoL-5wrGOtW8MYCNvy9WllilP36rPbB6aFQA83EvlG_jSbNZWFNKGhj2AuEFklsp2374cWSz4";
var VAPID_PRIVATE = "aqS1X_51A4GIr923rNOVqWMjIoHLzOQf4w4IqN13MwM";

webpush.setVapidDetails("mailto:ms55031@fer.hr", VAPID_PUBLIC, VAPID_PRIVATE);

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

var subscriptions = [];

app.get("/api/vapid-public-key", function (req, res) {
  res.json({ publicKey: VAPID_PUBLIC });
});

app.post("/api/subscribe", function (req, res) {
  var sub = req.body;
  if (!sub || !sub.endpoint) {
    return res.status(400).json({ error: "Invalid subscription" });
  }
  var exists = subscriptions.some(function (s) { return s.endpoint === sub.endpoint; });
  if (!exists) subscriptions.push(sub);
  res.status(201).json({ message: "Subscribed" });
});

app.post("/api/push", function (req, res) {
  var payload = JSON.stringify(req.body || { title: "Voice Notes", body: "Sync zavrsen!" });
  var sends = subscriptions.map(function (sub) {
    return webpush.sendNotification(sub, payload).catch(function (err) {
      if (err.statusCode === 410) {
        var idx = subscriptions.indexOf(sub);
        if (idx > -1) subscriptions.splice(idx, 1);
      }
    });
  });
  Promise.all(sends)
    .then(function () { res.json({ message: "Push sent" }); })
    .catch(function () { res.status(500).json({ error: "Push failed" }); });
});

app.listen(PORT, function () {
  console.log("Server pokrenut na http://localhost:" + PORT);
});
