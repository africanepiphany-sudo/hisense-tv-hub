(function () {
  var STORAGE_STREAMS_KEY = "tvhub_custom_streams_v1";
  var STORAGE_RELAY_KEY = "tvhub_relay_url_v1";
  var STORAGE_QUALITY_KEY = "tvhub_quality_v1";
  var DEFAULT_FALLBACK_RELAY = "http://10.55.83.215:8767";

  var TEST_STREAMS = [
    {
      name: "Test: Apple HLS (Classic TS)",
      tag: "HLS TEST",
      tagClass: "card-tag",
      desc: "Most compatible H.264/AAC HLS test stream for 2016 TV decoders.",
      url: "https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_4x3/bipbop_4x3_variant.m3u8"
    },
    {
      name: "Test: Apple HLS (fMP4)",
      tag: "HLS fMP4",
      tagClass: "card-tag",
      desc: "Modern fragmented-MP4 HLS test stream.",
      url: "https://devstreaming-cdn.apple.com/videos/streaming/examples/img_bipbop_adv_example_fmp4/master.m3u8"
    },
    {
      name: "Test: Big Buck Bunny (MP4)",
      tag: "H.264 MP4",
      tagClass: "card-tag card-tag-mp4",
      desc: "Progressive H.264 MP4 hosted on Google Cloud HTTPS.",
      url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4"
    }
  ];

  var FEATURED_STREAMS = [
    {
      name: "Tears of Steel (MP4)",
      tag: "MP4",
      tagClass: "card-tag card-tag-mp4",
      desc: "Blender open movie sample over Google HTTPS.",
      url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/TearsOfSteel.mp4"
    },
    {
      name: "Sintel (MP4)",
      tag: "MP4",
      tagClass: "card-tag card-tag-mp4",
      desc: "Open short film sample over Google HTTPS.",
      url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/Sintel.mp4"
    },
    {
      name: "Elephant Dream (MP4)",
      tag: "MP4",
      tagClass: "card-tag card-tag-mp4",
      desc: "Open animated film sample over Google HTTPS.",
      url: "https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4"
    }
  ];

  var FEED_LABELS = {
    home: "For You (Recommended)",
    subscriptions: "Subscriptions",
    watch_later: "Watch Later",
    history: "Watch History",
    liked: "Liked Videos",
    trending: "Trending on YouTube",
    live_now: "Live Now"
  };

  var activeTabId = "tab-youtube";
  var activeFeedType = "trending";
  var focusedEl = null;
  var playerActive = false;
  var hudTimer = null;
  var currentStreamTitle = "";
  var currentStreamQuality = "";
  var selectedQuality = "480p";
  var lastCmdSeq = -1;
  var pollDelayMs = 2500;
  var pollTimer = null;

  function byId(id) {
    return document.getElementById(id);
  }

  function setText(id, text) {
    var el = byId(id);
    if (!el) {
      return;
    }
    if (typeof el.textContent !== "undefined") {
      el.textContent = text;
    } else {
      el.innerText = text;
    }
  }

  function setStatus(id, text, kind) {
    var el = byId(id);
    if (!el) {
      return;
    }
    var base = el.id === "global-status" ? "status-badge" : "status-box";
    if (kind === "ok") {
      el.className = base + (base === "status-badge" ? " status-ok" : " status-box-ok");
    } else if (kind === "err") {
      el.className = base + (base === "status-badge" ? " status-err" : " status-box-err");
    } else {
      el.className = base;
    }
    setText(id, text);
  }

  function setAuthBadge(signedIn, label) {
    var el = byId("yt-auth-badge");
    if (!el) {
      return;
    }
    if (signedIn) {
      el.className = "auth-pill auth-pill-signed";
      setText("yt-auth-badge", "Signed In (" + (label || "local") + ")");
    } else {
      el.className = "auth-pill";
      setText("yt-auth-badge", "Guest Mode");
    }
  }

  function hasClass(el, cls) {
    if (!el || !el.className) {
      return false;
    }
    return (" " + el.className + " ").indexOf(" " + cls + " ") !== -1;
  }

  function addClass(el, cls) {
    if (!el || hasClass(el, cls)) {
      return;
    }
    el.className = (el.className ? el.className + " " : "") + cls;
  }

  function removeClass(el, cls) {
    if (!el || !el.className) {
      return;
    }
    var parts = el.className.split(" ");
    var kept = [];
    var i;
    for (i = 0; i < parts.length; i = i + 1) {
      if (parts[i] && parts[i] !== cls) {
        kept.push(parts[i]);
      }
    }
    el.className = kept.join(" ");
  }

  function pad2(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function updateClock() {
    var d = new Date();
    setText("tv-clock", pad2(d.getHours()) + ":" + pad2(d.getMinutes()));
  }

  function trimStr(s) {
    if (typeof s !== "string") {
      return "";
    }
    return s.replace(/^\s+|\s+$/g, "");
  }

  function safeStorageGet(key) {
    try {
      if (window.localStorage) {
        return window.localStorage.getItem(key);
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function safeStorageSet(key, val) {
    try {
      if (window.localStorage) {
        window.localStorage.setItem(key, val);
        return true;
      }
    } catch (e) {
      return false;
    }
    return false;
  }

  function loadCustomStreams() {
    var raw = safeStorageGet(STORAGE_STREAMS_KEY);
    if (!raw) {
      return [];
    }
    try {
      var parsed = JSON.parse(raw);
      if (Object.prototype.toString.call(parsed) === "[object Array]") {
        return parsed;
      }
    } catch (e) {
      return [];
    }
    return [];
  }

  function saveCustomStreams(list) {
    try {
      return safeStorageSet(STORAGE_STREAMS_KEY, JSON.stringify(list));
    } catch (e) {
      return false;
    }
  }

  function getDefaultRelayUrl() {
    var saved = safeStorageGet(STORAGE_RELAY_KEY);
    if (saved) {
      return saved;
    }
    var host = (window.location && window.location.hostname) ? window.location.hostname : "";
    var proto = (window.location && window.location.protocol) ? window.location.protocol : "";
    if (proto === "http:" && host && host.indexOf("github.io") === -1 && host.indexOf("pages.dev") === -1) {
      return window.location.protocol + "//" + window.location.host;
    }
    return DEFAULT_FALLBACK_RELAY;
  }

  function getCurrentRelayUrl() {
    var relayInput = byId("yt-relay-url");
    var val = relayInput ? trimStr(relayInput.value) : "";
    if (!val) {
      val = getDefaultRelayUrl();
    }
    return val.replace(/\/+$/, "");
  }

  function getQueryParam(searchOrHash, name) {
    var raw = searchOrHash || "";
    if (raw.charAt(0) === "?" || raw.charAt(0) === "#") {
      raw = raw.slice(1);
    }
    var parts = raw.split("&");
    var i;
    var pair;
    var k;
    for (i = 0; i < parts.length; i = i + 1) {
      pair = parts[i].split("=");
      k = decodeURIComponent(pair[0] || "");
      if (k === name && pair.length >= 2) {
        return decodeURIComponent(pair.slice(1).join("=").replace(/\+/g, " "));
      }
    }
    return null;
  }

  function xhrGetJson(url, timeoutMs, callback) {
    var req = new XMLHttpRequest();
    var done = false;

    function finish(ok, data, errMsg) {
      if (!done) {
        done = true;
        callback(ok, data, errMsg);
      }
    }

    try {
      req.open("GET", url, true);
      req.onreadystatechange = function () {
        if (req.readyState === 4) {
          var parsed = null;
          try {
            parsed = JSON.parse(req.responseText);
          } catch (eParse) {
            parsed = null;
          }
          if (req.status >= 200 && req.status < 300) {
            if (parsed !== null) {
              finish(true, parsed, null);
            } else {
              finish(false, null, "Invalid JSON response");
            }
          } else {
            var bodyErr = (parsed && parsed.error) ? parsed.error : ("HTTP " + req.status);
            finish(false, parsed, bodyErr);
          }
        }
      };
      req.onerror = function () {
        finish(false, null, "Network error (is relay running?)");
      };
      req.ontimeout = function () {
        finish(false, null, "Request timed out");
      };
      req.timeout = timeoutMs || 15000;
      req.send(null);
    } catch (e) {
      finish(false, null, String(e));
    }
  }

  function xhrPostJson(url, payload, timeoutMs, callback) {
    var req = new XMLHttpRequest();
    try {
      req.open("POST", url, true);
      req.setRequestHeader("Content-Type", "application/json;charset=UTF-8");
      req.onreadystatechange = function () {
        if (req.readyState === 4 && callback) {
          callback(req.status >= 200 && req.status < 300, req.status);
        }
      };
      req.onerror = function () {
        if (callback) {
          callback(false, 0);
        }
      };
      req.timeout = timeoutMs || 4000;
      req.send(JSON.stringify(payload));
    } catch (e) {
      if (callback) {
        callback(false, 0);
      }
    }
  }

  function updateQualityButtons() {
    var bar = byId("yt-quality-bar");
    if (!bar) {
      return;
    }
    var btns = bar.getElementsByClassName("quality-btn");
    var i;
    for (i = 0; i < btns.length; i = i + 1) {
      if (btns[i].getAttribute("data-quality") === selectedQuality) {
        addClass(btns[i], "selected");
      } else {
        removeClass(btns[i], "selected");
      }
    }
  }

  function updateFeedButtons() {
    var bar = byId("yt-feed-bar");
    if (!bar) {
      return;
    }
    var btns = bar.getElementsByClassName("feed-btn");
    var i;
    for (i = 0; i < btns.length; i = i + 1) {
      if (btns[i].getAttribute("data-feed") === activeFeedType) {
        addClass(btns[i], "selected");
      } else {
        removeClass(btns[i], "selected");
      }
    }
  }

  function updateRemoteHint() {
    var relay = getCurrentRelayUrl();
    setText("phone-remote-url", relay + "/remote");
  }

  function reportTvStatus(state, title, quality) {
    var relay = getCurrentRelayUrl();
    if (!relay) {
      return;
    }
    xhrPostJson(relay + "/api/tv-status", {
      state: state,
      title: title || "",
      quality: quality || ""
    }, 3000, null);
  }

  /* Rendering Cards */
  function createStreamCard(item, index, onPlay, onDelete) {
    var card = document.createElement("div");
    card.className = "card focusable";
    if ((index + 1) % 3 === 0) {
      card.className += " card-last";
    }
    card.setAttribute("tabindex", "0");

    if (item.thumbnail) {
      var img = document.createElement("img");
      img.className = "card-thumb";
      img.src = item.thumbnail;
      img.alt = "";
      card.appendChild(img);
    }

    var tag = document.createElement("div");
    tag.className = item.tagClass || "card-tag";
    tag.appendChild(document.createTextNode(item.tag || "STREAM"));
    card.appendChild(tag);

    var title = document.createElement("div");
    title.className = "card-title";
    title.appendChild(document.createTextNode(item.name || "Untitled Stream"));
    card.appendChild(title);

    var desc = document.createElement("div");
    desc.className = "card-desc";
    desc.appendChild(document.createTextNode(item.desc || item.url || ""));
    card.appendChild(desc);

    card.onclick = function () {
      onPlay(item);
    };

    if (onDelete) {
      var actions = document.createElement("div");
      actions.className = "card-actions";
      var delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "btn btn-danger btn-small focusable";
      delBtn.appendChild(document.createTextNode("Delete"));
      delBtn.onclick = function (evt) {
        var e = evt || window.event;
        if (e && e.stopPropagation) {
          e.stopPropagation();
        }
        onDelete(index);
      };
      actions.appendChild(delBtn);
      card.appendChild(actions);
    }

    return card;
  }

  function renderHomeGrids() {
    var testGrid = byId("home-test-grid");
    var featGrid = byId("home-featured-grid");
    var i;
    if (testGrid) {
      testGrid.innerHTML = "";
      for (i = 0; i < TEST_STREAMS.length; i = i + 1) {
        testGrid.appendChild(createStreamCard(TEST_STREAMS[i], i, function (s) {
          playStream(s.name, s.url, "TEST");
        }, null));
      }
    }
    if (featGrid) {
      featGrid.innerHTML = "";
      for (i = 0; i < FEATURED_STREAMS.length; i = i + 1) {
        featGrid.appendChild(createStreamCard(FEATURED_STREAMS[i], i, function (s) {
          playStream(s.name, s.url, "MP4");
        }, null));
      }
    }
  }

  function renderCustomStreams() {
    var grid = byId("custom-streams-grid");
    if (!grid) {
      return;
    }
    grid.innerHTML = "";
    var list = loadCustomStreams();
    if (list.length === 0) {
      var msg = document.createElement("div");
      msg.className = "helper-text";
      msg.appendChild(document.createTextNode("No saved streams yet. Add an .m3u8 or .mp4 URL above."));
      grid.appendChild(msg);
      return;
    }
    var i;
    for (i = 0; i < list.length; i = i + 1) {
      var entry = {
        name: list[i].name || "Saved Stream",
        url: list[i].url || "",
        tag: (list[i].url || "").indexOf(".m3u8") !== -1 ? "HLS" : "STREAM",
        tagClass: (list[i].url || "").indexOf(".m3u8") !== -1 ? "card-tag card-tag-live" : "card-tag card-tag-mp4",
        desc: list[i].url || ""
      };
      grid.appendChild(createStreamCard(entry, i, function (s) {
        playStream(s.name, s.url, s.tag);
      }, function (idx) {
        var cur = loadCustomStreams();
        cur.splice(idx, 1);
        saveCustomStreams(cur);
        renderCustomStreams();
        setStatus("custom-stream-status", "Stream removed.", "ok");
      }));
    }
  }

  function renderYouTubeVideos(results, emptyMessage) {
    var grid = byId("yt-video-grid");
    if (!grid) {
      return;
    }
    grid.innerHTML = "";
    if (!results || results.length === 0) {
      var empty = document.createElement("div");
      empty.className = "helper-text";
      empty.appendChild(document.createTextNode(emptyMessage || "No videos found."));
      grid.appendChild(empty);
      return;
    }
    var i;
    for (i = 0; i < results.length; i = i + 1) {
      var r = results[i];
      var item = {
        name: r.title || r.video_id || "YouTube Video",
        url: r.url || r.video_id || "",
        thumbnail: r.thumbnail || "",
        tag: r.is_live ? "LIVE" : (r.duration_text || "VIDEO"),
        tagClass: r.is_live ? "card-tag card-tag-live" : "card-tag",
        desc: (r.channel || "YouTube") + " | OK = play (" + selectedQuality + ")"
      };
      grid.appendChild(createStreamCard(item, i, function (s) {
        resolveYouTubeAndPlay(s.url, s.name);
      }, null));
    }
  }

  /* Video Player Engine */
  function formatTime(sec) {
    if (typeof sec !== "number" || isNaN(sec) || !isFinite(sec) || sec < 0) {
      return "LIVE";
    }
    var total = Math.floor(sec);
    var h = Math.floor(total / 3600);
    var m = Math.floor((total % 3600) / 60);
    var s = total % 60;
    if (h > 0) {
      return h + ":" + pad2(m) + ":" + pad2(s);
    }
    return pad2(m) + ":" + pad2(s);
  }

  function errorCodeText(code) {
    if (code === 1) { return "1 (ABORTED)"; }
    if (code === 2) { return "2 (NETWORK)"; }
    if (code === 3) { return "3 (DECODE)"; }
    if (code === 4) { return "4 (SRC_NOT_SUPPORTED)"; }
    return String(code);
  }

  function showHud(autoHide) {
    var hud = byId("player-hud");
    if (!hud) {
      return;
    }
    removeClass(hud, "hidden");
    if (hudTimer) {
      clearTimeout(hudTimer);
      hudTimer = null;
    }
    if (autoHide) {
      hudTimer = setTimeout(function () {
        var v = byId("tv-video");
        if (playerActive && v && !v.paused && !v.error) {
          addClass(hud, "hidden");
        }
      }, 5000);
    }
  }

  function updateHudMeta(stateLabel) {
    var v = byId("tv-video");
    var timeText = "";
    if (v) {
      if (typeof v.duration === "number" && isFinite(v.duration) && v.duration > 0) {
        timeText = " | " + formatTime(v.currentTime) + " / " + formatTime(v.duration);
      } else {
        timeText = " | LIVE / " + formatTime(v.currentTime);
      }
    }
    setText("hud-meta", stateLabel + timeText);
  }

  function playStream(title, url, qualityLabel) {
    var overlay = byId("player-overlay");
    var video = byId("tv-video");
    if (!overlay || !video) {
      return;
    }
    if (!url) {
      setStatus("global-status", "Empty stream URL", "err");
      return;
    }

    currentStreamTitle = title || "Video Stream";
    currentStreamQuality = qualityLabel || "";
    playerActive = true;
    addClass(overlay, "active");
    setText("hud-title", currentStreamTitle + (currentStreamQuality ? " [" + currentStreamQuality + "]" : ""));
    setText("hud-error", "");
    updateHudMeta("Loading...");
    showHud(false);
    setStatus("global-status", "Playing: " + currentStreamTitle, "ok");
    reportTvStatus("playing", currentStreamTitle, currentStreamQuality);

    try {
      video.src = url;
      if (typeof video.load === "function") {
        video.load();
      }
      if (typeof video.play === "function") {
        video.play();
      }
    } catch (e) {
      setText("hud-error", "Play exception: " + String(e));
      showHud(false);
    }
  }

  function stopAndExitPlayer() {
    var overlay = byId("player-overlay");
    var video = byId("tv-video");
    if (hudTimer) {
      clearTimeout(hudTimer);
      hudTimer = null;
    }
    if (video) {
      try {
        video.pause();
        video.removeAttribute("src");
        if (typeof video.load === "function") {
          video.load();
        }
      } catch (e) {
        // ignore
      }
    }
    if (overlay) {
      removeClass(overlay, "active");
    }
    playerActive = false;
    setStatus("global-status", "Ready", "info");
    reportTvStatus("idle", "", "");
    if (focusedEl) {
      setFocus(focusedEl);
    }
  }

  function togglePlayPause() {
    var v = byId("tv-video");
    if (!v) {
      return;
    }
    try {
      if (v.paused) {
        v.play();
      } else {
        v.pause();
      }
    } catch (e) {
      setText("hud-error", String(e));
    }
    showHud(true);
  }

  function seekBy(deltaSec) {
    var v = byId("tv-video");
    if (!v) {
      return;
    }
    try {
      if (typeof v.currentTime === "number" && isFinite(v.currentTime)) {
        var next = v.currentTime + deltaSec;
        if (next < 0) {
          next = 0;
        }
        v.currentTime = next;
      }
    } catch (e) {
      // live streams may disallow seeking
    }
    showHud(true);
  }

  function bindVideoEvents() {
    var v = byId("tv-video");
    if (!v) {
      return;
    }
    v.onplaying = function () {
      setText("hud-error", "");
      updateHudMeta("Playing");
      showHud(true);
      reportTvStatus("playing", currentStreamTitle, currentStreamQuality);
    };
    v.onwaiting = function () {
      updateHudMeta("Buffering...");
      showHud(false);
    };
    v.onpause = function () {
      updateHudMeta("Paused");
      showHud(false);
      reportTvStatus("paused", currentStreamTitle, currentStreamQuality);
    };
    v.onended = function () {
      updateHudMeta("Ended");
      showHud(false);
      reportTvStatus("ended", currentStreamTitle, currentStreamQuality);
    };
    v.ontimeupdate = function () {
      if (playerActive) {
        updateHudMeta(v.paused ? "Paused" : "Playing");
      }
    };
    v.onerror = function () {
      var codeText = (v.error && typeof v.error.code === "number")
        ? errorCodeText(v.error.code)
        : "unknown";
      var msg = "Video Error: code=" + codeText +
        " | networkState=" + v.networkState +
        " | readyState=" + v.readyState;
      updateHudMeta("Error");
      setText("hud-error", msg);
      showHud(false);
      setStatus("global-status", "Playback error: " + codeText, "err");
    };
  }

  /* Tab Switching */
  function switchTab(tabId) {
    activeTabId = tabId;
    var tabs = document.getElementsByClassName("nav-tab");
    var i;
    for (i = 0; i < tabs.length; i = i + 1) {
      if (tabs[i].getAttribute("data-tab") === tabId) {
        addClass(tabs[i], "active");
      } else {
        removeClass(tabs[i], "active");
      }
    }
    var panels = document.getElementsByClassName("tab-panel");
    for (i = 0; i < panels.length; i = i + 1) {
      if (panels[i].id === tabId) {
        addClass(panels[i], "active");
      } else {
        removeClass(panels[i], "active");
      }
    }
    if (tabId === "tab-install") {
      refreshInstallMeta();
    }
  }

  /* Spatial / D-pad Navigation */
  function getRect(el) {
    var r = el.getBoundingClientRect();
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      cx: (r.left + r.right) / 2,
      cy: (r.top + r.bottom) / 2,
      width: r.right - r.left,
      height: r.bottom - r.top
    };
  }

  function isElementVisible(el) {
    if (!el || el.offsetParent === null) {
      return false;
    }
    var r = el.getBoundingClientRect();
    return (r.right - r.left) > 0 && (r.bottom - r.top) > 0;
  }

  function getFocusableElements() {
    var out = [];
    var nav = byId("nav-bar");
    var panel = byId(activeTabId);
    var containers = [nav, panel];
    var c;
    var items;
    var i;
    for (c = 0; c < containers.length; c = c + 1) {
      if (!containers[c]) {
        continue;
      }
      items = containers[c].getElementsByClassName("focusable");
      for (i = 0; i < items.length; i = i + 1) {
        if (isElementVisible(items[i])) {
          out.push(items[i]);
        }
      }
    }
    return out;
  }

  function setFocus(el) {
    if (!el) {
      return;
    }
    if (focusedEl && focusedEl !== el) {
      removeClass(focusedEl, "focused");
    }
    focusedEl = el;
    addClass(el, "focused");
    try {
      el.focus();
    } catch (e) {
      // ignore
    }
    try {
      if (typeof el.scrollIntoView === "function") {
        el.scrollIntoView(false);
      }
    } catch (e2) {
      // ignore
    }
  }

  function moveFocus(direction) {
    var list = getFocusableElements();
    if (list.length === 0) {
      return;
    }
    if (!focusedEl || !isElementVisible(focusedEl)) {
      setFocus(list[0]);
      return;
    }
    var cur = getRect(focusedEl);
    var bestEl = null;
    var bestScore = 1000000000;
    var i;
    var cand;
    var r;
    var dx;
    var dy;
    var primary;
    var secondary;
    var score;

    for (i = 0; i < list.length; i = i + 1) {
      cand = list[i];
      if (cand === focusedEl) {
        continue;
      }
      r = getRect(cand);
      dx = r.cx - cur.cx;
      dy = r.cy - cur.cy;

      if (direction === "right" && dx <= 5) { continue; }
      if (direction === "left" && dx >= -5) { continue; }
      if (direction === "down" && dy <= 5) { continue; }
      if (direction === "up" && dy >= -5) { continue; }

      if (direction === "left" || direction === "right") {
        primary = Math.abs(dx);
        secondary = Math.abs(dy);
      } else {
        primary = Math.abs(dy);
        secondary = Math.abs(dx);
      }
      score = primary + (secondary * 2.5);
      if (score < bestScore) {
        bestScore = score;
        bestEl = cand;
      }
    }

    if (bestEl) {
      setFocus(bestEl);
    }
  }

  /* YouTube Feed, Search & VOD/Live Resolver */
  function buildQualityHudLabel(quality, mbPerHour, totalMb) {
    var label = quality || "";
    if (totalMb) {
      label = (label ? label + " " : "") + "~" + totalMb + " MB total";
    } else if (mbPerHour) {
      label = (label ? label + " " : "") + "~" + mbPerHour + " MB/hr";
    }
    return label;
  }

  function resolveYouTubeAndPlay(overrideUrl, overrideTitle) {
    var relay = getCurrentRelayUrl();
    var ytInput = byId("yt-url-input");
    var ytUrl = trimStr(typeof overrideUrl === "string" ? overrideUrl : (ytInput ? ytInput.value : ""));

    if (!relay) {
      setStatus("yt-status", "Please enter a Relay Server URL (e.g. http://10.55.83.215:8767).", "err");
      return;
    }
    if (!ytUrl) {
      setStatus("yt-status", "Please enter a YouTube URL or select a video card.", "err");
      return;
    }
    safeStorageSet(STORAGE_RELAY_KEY, relay);
    updateRemoteHint();
    setStatus("yt-status", "Resolving (" + selectedQuality + ") via " + relay + "...", "info");

    var endpoint = relay + "/api/resolve?quality=" + encodeURIComponent(selectedQuality) +
      "&url=" + encodeURIComponent(ytUrl);
    xhrGetJson(endpoint, 35000, function (ok, data, errMsg) {
      if (!ok || !data || !data.ok) {
        var reason = (data && data.error) ? data.error : (errMsg || "Unknown error");
        setStatus("yt-status", "Resolve failed: " + reason, "err");
        return;
      }
      var streamUrl = data.selected_url || data.hls_url || data.mp4_url;
      if (!streamUrl) {
        setStatus("yt-status", "No playable HLS or MP4 URL returned by relay.", "err");
        return;
      }
      var qLabel = buildQualityHudLabel(
        data.selected_quality || selectedQuality,
        data.selected_mb_per_hour,
        data.selected_total_mb
      );
      var title = data.title || overrideTitle || data.video_id || "YouTube Video";
      setStatus("yt-status", "Playing [" + qLabel + "]: " + title, "ok");
      playStream(title, streamUrl, qLabel);
    });
  }

  function loadYouTubeFeed(feedType) {
    activeFeedType = feedType || "trending";
    updateFeedButtons();
    var relay = getCurrentRelayUrl();
    var label = FEED_LABELS[activeFeedType] || activeFeedType;
    setText("yt-grid-title", "YouTube Feed: " + label);
    setStatus("yt-status", "Loading " + label + " from " + relay + "...", "info");

    xhrGetJson(relay + "/api/feed?limit=15&type=" + encodeURIComponent(activeFeedType), 25000, function (ok, data, errMsg) {
      if (!ok || !data || !data.ok) {
        var msg = (data && data.error) ? data.error : (errMsg || "Could not load feed.");
        setStatus("yt-status", msg, "err");
        renderYouTubeVideos([], msg);
        return;
      }
      var items = data.results || [];
      renderYouTubeVideos(items, "No videos in this feed yet.");
      setStatus("yt-status", label + ": loaded " + items.length + " video(s). Move down and press OK to watch at " + selectedQuality + ".", "ok");
    });
  }

  function searchYouTubeOnTV(liveOnly) {
    var relay = getCurrentRelayUrl();
    var qInput = byId("yt-search-input");
    var query = trimStr(qInput ? qInput.value : "");
    if (!query) {
      setStatus("yt-status", "Type a search phrase in 'Search YouTube' first.", "err");
      return;
    }
    safeStorageSet(STORAGE_RELAY_KEY, relay);
    updateRemoteHint();
    setText("yt-grid-title", "Search Results: " + query + (liveOnly ? " (Live Only)" : ""));
    setStatus("yt-status", "Searching YouTube" + (liveOnly ? " (live only)" : "") + " for '" + query + "'...", "info");
    var endpoint = relay + "/api/search?limit=15&live=" + (liveOnly ? "1" : "0") + "&q=" + encodeURIComponent(query);
    xhrGetJson(endpoint, 25000, function (ok, data, errMsg) {
      if (!ok || !data || !data.ok) {
        var reason = (data && data.error) ? data.error : (errMsg || "Search failed");
        setStatus("yt-status", "Search failed: " + reason, "err");
        return;
      }
      var items = data.results || [];
      renderYouTubeVideos(items, "No matching videos found.");
      setStatus("yt-status", "Found " + items.length + " video(s). Move down and press OK to play at " + selectedQuality + ".", "ok");
    });
  }

  function checkRelayAuthAndBootFeed() {
    var relay = getCurrentRelayUrl();
    xhrGetJson(relay + "/api/ping", 5000, function (ok, data) {
      if (ok && data && data.ok) {
        var auth = data.auth || {};
        var signedIn = !!auth.signed_in;
        setAuthBadge(signedIn, auth.label || "");
        activeFeedType = signedIn ? "home" : "trending";
        updateFeedButtons();
        loadYouTubeFeed(activeFeedType);
      } else {
        setAuthBadge(false, "");
        setStatus("yt-status", "Relay offline at " + relay + ". Start 'python youtube_to_tv.py --serve' on your PC to load YouTube feeds & play videos.", "err");
        renderYouTubeVideos([], "Relay server is offline. Use Tests & Samples or My Streams anytime.");
      }
    });
  }

  function handleRemoteCommand(cmd) {
    if (!cmd || !cmd.action) {
      return;
    }
    if (cmd.action === "play" && cmd.url) {
      var qLabel = buildQualityHudLabel(cmd.quality, cmd.est_mb_per_hour, cmd.est_total_mb);
      playStream(cmd.title || "Remote Stream", cmd.url, qLabel);
      return;
    }
    if (cmd.action === "toggle" && playerActive) {
      togglePlayPause();
      return;
    }
    if (cmd.action === "seek" && playerActive) {
      seekBy(typeof cmd.delta === "number" ? cmd.delta : 15);
      return;
    }
    if (cmd.action === "stop" && playerActive) {
      stopAndExitPlayer();
    }
  }

  function pollRemoteCommands() {
    var relay = getCurrentRelayUrl();
    if (!relay) {
      pollTimer = setTimeout(pollRemoteCommands, 6000);
      return;
    }
    var since = lastCmdSeq < 0 ? 0 : lastCmdSeq;
    xhrGetJson(relay + "/api/tv-command?since=" + since, 4000, function (ok, data) {
      if (ok && data && data.ok) {
        pollDelayMs = 2500;
        var serverSeq = typeof data.seq === "number" ? data.seq : 0;
        if (lastCmdSeq < 0) {
          lastCmdSeq = serverSeq;
        } else if (data.command && serverSeq > lastCmdSeq) {
          lastCmdSeq = serverSeq;
          handleRemoteCommand(data.command);
        }
      } else {
        pollDelayMs = 6000;
      }
      pollTimer = setTimeout(pollRemoteCommands, pollDelayMs);
    });
  }

  function pingRelay() {
    var relay = getCurrentRelayUrl();
    if (!relay) {
      setStatus("yt-status", "Relay URL is empty.", "err");
      return;
    }
    setStatus("yt-status", "Pinging " + relay + "/api/ping ...", "info");
    xhrGetJson(relay + "/api/ping", 6000, function (ok, data, errMsg) {
      if (ok && data && data.ok) {
        safeStorageSet(STORAGE_RELAY_KEY, relay);
        var auth = data.auth || {};
        setAuthBadge(!!auth.signed_in, auth.label || "");
        setStatus("yt-status", "Relay online at " + relay + " (" + (auth.signed_in ? "Signed In" : "Guest Mode") + ")!", "ok");
      } else {
        setAuthBadge(false, "");
        setStatus("yt-status", "Relay unreachable: " + (errMsg || "error"), "err");
      }
    });
  }

  /* Hisense App Manager Integration */
  function refreshInstallMeta() {
    var urlInput = byId("install-app-url");
    var appUrl = trimStr(urlInput ? urlInput.value : "");
    if (!appUrl) {
      appUrl = window.location.href.split("#")[0].split("?")[0];
      if (urlInput) {
        urlInput.value = appUrl;
      }
    }
    var baseDir = appUrl;
    var idx = baseDir.lastIndexOf("/");
    if (idx !== -1) {
      baseDir = baseDir.slice(0, idx + 1);
    } else {
      baseDir = baseDir + "/";
    }
    setText(
      "install-icons-cell",
      baseDir + "icon-128.png | " + baseDir + "icon-256.png | " + baseDir + "thumbnail.png"
    );

    var hasGet = typeof window.Hisense_getInstalledApps === "function";
    var hasInst = typeof window.Hisense_installApp === "function";
    var hasUninst = typeof window.Hisense_uninstallApp === "function";
    setText(
      "api-availability-cell",
      "getInstalledApps=" + hasGet + ", installApp=" + hasInst + ", uninstallApp=" + hasUninst
    );
  }

  function loadInstalledApps() {
    refreshInstallMeta();
    if (typeof window.Hisense_getInstalledApps !== "function") {
      setText("installed-apps-box", "Hisense_getInstalledApps is not available in this browser.");
      return;
    }
    setText("installed-apps-box", "Querying Hisense_getInstalledApps(callback)...");
    try {
      window.Hisense_getInstalledApps(function (res) {
        try {
          if (typeof res === "string") {
            setText("installed-apps-box", res);
          } else {
            setText("installed-apps-box", JSON.stringify(res, null, 2));
          }
          setStatus("install-status", "Installed apps list loaded.", "ok");
        } catch (eFmt) {
          setText("installed-apps-box", String(res));
        }
      });
    } catch (e) {
      setText("installed-apps-box", "Error calling Hisense_getInstalledApps: " + String(e));
      setStatus("install-status", "Failed to load installed apps: " + String(e), "err");
    }
  }

  function installAppToTV() {
    if (typeof window.Hisense_installApp !== "function") {
      setStatus("install-status", "Hisense_installApp is not available in this browser.", "err");
      return;
    }
    var appId = trimStr((byId("install-app-id") || {}).value || "hisense_tv_hub_custom");
    var appName = trimStr((byId("install-app-name") || {}).value || "TV Hub");
    var appUrl = trimStr((byId("install-app-url") || {}).value || "");
    if (!appUrl) {
      appUrl = window.location.href.split("#")[0].split("?")[0];
    }
    var baseDir = appUrl;
    var idx = baseDir.lastIndexOf("/");
    if (idx !== -1) {
      baseDir = baseDir.slice(0, idx + 1);
    } else {
      baseDir = baseDir + "/";
    }
    var thumb = baseDir + "thumbnail.png";
    var iconSmall = baseDir + "icon-128.png";
    var iconBig = baseDir + "icon-256.png";

    setStatus("install-status", "Installing '" + appName + "' (" + appId + ")...", "info");
    try {
      window.Hisense_installApp(appId, appName, thumb, iconSmall, iconBig, appUrl, function (res) {
        setStatus("install-status", "Hisense_installApp callback: " + String(res), "ok");
        loadInstalledApps();
      });
    } catch (e) {
      setStatus("install-status", "Install error: " + String(e), "err");
    }
  }

  function uninstallAppFromTV() {
    if (typeof window.Hisense_uninstallApp !== "function") {
      setStatus("install-status", "Hisense_uninstallApp is not available in this browser.", "err");
      return;
    }
    var appId = trimStr((byId("install-app-id") || {}).value || "hisense_tv_hub_custom");
    setStatus("install-status", "Uninstalling '" + appId + "'...", "info");
    try {
      window.Hisense_uninstallApp(appId, function (res) {
        setStatus("install-status", "Hisense_uninstallApp callback: " + String(res), "ok");
        loadInstalledApps();
      });
    } catch (e) {
      setStatus("install-status", "Uninstall error: " + String(e), "err");
    }
  }

  function probeIconHttps(url, label, done) {
    var img = new Image();
    var finished = false;
    var timer = setTimeout(function () {
      if (!finished) {
        finished = true;
        done(label + "=timeout");
      }
    }, 5000);
    img.onload = function () {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        done(label + "=OK");
      }
    };
    img.onerror = function () {
      if (!finished) {
        finished = true;
        clearTimeout(timer);
        done(label + "=ERROR");
      }
    };
    img.src = url + "?cb=" + (new Date().getTime());
  }

  function testGithubHttps() {
    setText("https-test-cell", "Testing github.com and pages.github.com...");
    var parts = [];
    var remaining = 2;
    function onDone(res) {
      parts.push(res);
      remaining = remaining - 1;
      if (remaining === 0) {
        setText("https-test-cell", parts.join(" | "));
      }
    }
    probeIconHttps("https://github.com/favicon.ico", "github.com", onDone);
    probeIconHttps("https://pages.github.com/favicon.ico", "pages.github.com", onDone);
  }

  /* Bind UI & Remote Control */
  function bindControls() {
    var tabs = document.getElementsByClassName("nav-tab");
    var i;
    for (i = 0; i < tabs.length; i = i + 1) {
      (function (tabBtn) {
        tabBtn.onclick = function () {
          switchTab(tabBtn.getAttribute("data-tab"));
        };
      })(tabs[i]);
    }

    var qBar = byId("yt-quality-bar");
    if (qBar) {
      var qBtns = qBar.getElementsByClassName("quality-btn");
      for (i = 0; i < qBtns.length; i = i + 1) {
        (function (qb) {
          qb.onclick = function () {
            selectedQuality = qb.getAttribute("data-quality") || "480p";
            safeStorageSet(STORAGE_QUALITY_KEY, selectedQuality);
            updateQualityButtons();
            setStatus("yt-status", "Quality lock set to " + selectedQuality + " (saves data bundles).", "ok");
          };
        })(qBtns[i]);
      }
    }

    var fBar = byId("yt-feed-bar");
    if (fBar) {
      var fBtns = fBar.getElementsByClassName("feed-btn");
      for (i = 0; i < fBtns.length; i = i + 1) {
        (function (fb) {
          fb.onclick = function () {
            loadYouTubeFeed(fb.getAttribute("data-feed") || "trending");
          };
        })(fBtns[i]);
      }
    }

    byId("btn-yt-search-all").onclick = function () { searchYouTubeOnTV(false); };
    byId("btn-yt-search-live").onclick = function () { searchYouTubeOnTV(true); };
    byId("btn-yt-refresh-feed").onclick = function () { loadYouTubeFeed(activeFeedType); };
    byId("btn-yt-resolve").onclick = function () { resolveYouTubeAndPlay(null, null); };
    byId("btn-yt-save-relay").onclick = function () {
      var relay = trimStr(byId("yt-relay-url").value).replace(/\/+$/, "");
      if (relay) {
        safeStorageSet(STORAGE_RELAY_KEY, relay);
        updateRemoteHint();
        setStatus("yt-status", "Saved relay URL: " + relay, "ok");
        checkRelayAuthAndBootFeed();
      }
    };
    byId("btn-yt-ping").onclick = pingRelay;

    byId("btn-play-direct").onclick = function () {
      var url = trimStr(byId("direct-hls-input").value);
      if (!url) {
        setStatus("direct-status", "Paste a direct .m3u8 or .mp4 URL first.", "err");
        return;
      }
      setStatus("direct-status", "Launching direct stream...", "ok");
      playStream("Direct Stream", url, "DIRECT");
    };

    byId("btn-add-stream").onclick = function () {
      var name = trimStr(byId("custom-name").value);
      var url = trimStr(byId("custom-url").value);
      if (!url) {
        setStatus("custom-stream-status", "Please enter a valid .m3u8 or .mp4 URL.", "err");
        return;
      }
      var list = loadCustomStreams();
      list.push({ name: name || "Custom Stream " + (list.length + 1), url: url });
      saveCustomStreams(list);
      byId("custom-name").value = "";
      byId("custom-url").value = "";
      renderCustomStreams();
      setStatus("custom-stream-status", "Saved stream to TV localStorage.", "ok");
    };

    byId("btn-play-custom-now").onclick = function () {
      var name = trimStr(byId("custom-name").value) || "Custom Stream";
      var url = trimStr(byId("custom-url").value);
      if (!url) {
        setStatus("custom-stream-status", "Enter a stream URL first.", "err");
        return;
      }
      playStream(name, url, "CUSTOM");
    };

    byId("btn-install-app").onclick = installAppToTV;
    byId("btn-uninstall-app").onclick = uninstallAppFromTV;
    byId("btn-refresh-apps").onclick = loadInstalledApps;
    byId("btn-test-github-https").onclick = testGithubHttps;
  }

  function handleKeyDown(evt) {
    var e = evt || window.event;
    var code = e.keyCode || e.which || 0;
    setText("last-key-readout", "Last key: " + code);

    var isBack = (code === 8 || code === 27 || code === 461 || code === 10009 || code === 166);
    var activeTag = (document.activeElement && document.activeElement.tagName)
      ? document.activeElement.tagName.toUpperCase()
      : "";
    var isInputFocused = (activeTag === "INPUT" || activeTag === "TEXTAREA");

    if (playerActive) {
      showHud(true);
      if (isBack || code === 413) {
        if (e.preventDefault) { e.preventDefault(); }
        stopAndExitPlayer();
        return false;
      }
      if (code === 13 || code === 415 || code === 19 || code === 179) {
        if (e.preventDefault) { e.preventDefault(); }
        togglePlayPause();
        return false;
      }
      if (code === 37 || code === 412) {
        if (e.preventDefault) { e.preventDefault(); }
        seekBy(-15);
        return false;
      }
      if (code === 39 || code === 417) {
        if (e.preventDefault) { e.preventDefault(); }
        seekBy(15);
        return false;
      }
      return true;
    }

    if (isInputFocused) {
      if (code === 38) {
        if (e.preventDefault) { e.preventDefault(); }
        moveFocus("up");
        return false;
      }
      if (code === 40) {
        if (e.preventDefault) { e.preventDefault(); }
        moveFocus("down");
        return false;
      }
      if (code === 27) {
        if (e.preventDefault) { e.preventDefault(); }
        try { document.activeElement.blur(); } catch (eBlur) { /* ignore */ }
        moveFocus("down");
        return false;
      }
      return true;
    }

    if (code === 37) {
      if (e.preventDefault) { e.preventDefault(); }
      moveFocus("left");
      return false;
    }
    if (code === 38) {
      if (e.preventDefault) { e.preventDefault(); }
      moveFocus("up");
      return false;
    }
    if (code === 39) {
      if (e.preventDefault) { e.preventDefault(); }
      moveFocus("right");
      return false;
    }
    if (code === 40) {
      if (e.preventDefault) { e.preventDefault(); }
      moveFocus("down");
      return false;
    }
    if (code === 13 && focusedEl) {
      var fTag = focusedEl.tagName ? focusedEl.tagName.toUpperCase() : "";
      if (fTag === "DIV" || fTag === "A") {
        if (e.preventDefault) { e.preventDefault(); }
        if (typeof focusedEl.onclick === "function") {
          focusedEl.onclick();
        }
        return false;
      }
    }
    return true;
  }

  function checkStartupPlayParam() {
    var playUrl = getQueryParam(window.location.hash, "play") || getQueryParam(window.location.search, "play");
    var playTitle = getQueryParam(window.location.hash, "title") || getQueryParam(window.location.search, "title") || "Handoff Stream";
    if (playUrl) {
      playStream(playTitle, playUrl, "");
    }
  }

  function init() {
    updateClock();
    setInterval(updateClock, 15000);

    var savedQuality = safeStorageGet(STORAGE_QUALITY_KEY);
    if (savedQuality) {
      selectedQuality = savedQuality;
    }
    var relayInput = byId("yt-relay-url");
    if (relayInput) {
      relayInput.value = getDefaultRelayUrl();
    }
    updateQualityButtons();
    updateFeedButtons();
    updateRemoteHint();

    var appUrlInput = byId("install-app-url");
    if (appUrlInput) {
      appUrlInput.value = window.location.href.split("#")[0].split("?")[0];
    }

    renderHomeGrids();
    renderCustomStreams();
    bindVideoEvents();
    bindControls();
    refreshInstallMeta();

    document.onkeydown = handleKeyDown;

    var initialFocus = getFocusableElements();
    if (initialFocus.length > 0) {
      setFocus(initialFocus[0]);
    }

    checkStartupPlayParam();
    checkRelayAuthAndBootFeed();
    pollRemoteCommands();
  }

  init();
})();
