/**
 * LittleBattle H5 - core helpers (ported from uMisc / uTime / uXMLNode utilities)
 * Runs on Cocos2d-html5 v2.2.3 (the official HTML5 branch of Cocos2d-x 2.x).
 */
var LB = window.LB || {};
LB.DESIGN_W = 960;
LB.DESIGN_H = 640;

LB.log = function () {
    if (window.LB_DEBUG && window.console) console.log.apply(console, arguments);
};

/** Read a text asset through the cocos2d-x FileUtils search path ("assets"). */
LB.readText = function (path) {
    return cc.FileUtils.getInstance().getTextFileData(path);
};

/** Parse an XML asset into a DOM Document. */
LB.parseXml = function (path) {
    var txt = LB.readText(path);
    if (!txt) throw new Error("XML not found: " + path);
    txt = txt.replace(/^\uFEFF/, "");
    var doc = new DOMParser().parseFromString(txt, "text/xml");
    if (!doc || !doc.documentElement) throw new Error("XML parse failed: " + path);
    return doc;
};

LB.children = function (node, tag) {
    var out = [], cs = node.childNodes;
    for (var i = 0; i < cs.length; i++) {
        if (cs[i].nodeType === 1 && (!tag || cs[i].tagName === tag)) out.push(cs[i]);
    }
    return out;
};

/** Preload a TexturePacker plist into the SAX cache and register its sprite frames. */
LB.addSpriteFrames = function (plistPath) {
    var fu = cc.FileUtils.getInstance();
    var full = fu.fullPathForFilename(plistPath);
    var sp = cc.SAXParser.getInstance();
    if (!sp._xmlDict[full]) {
        var txt = fu.getTextFileData(plistPath);
        if (!txt) { cc.log("plist missing: " + plistPath); return false; }
        sp._xmlDict[full] = txt;
    }
    cc.SpriteFrameCache.getInstance().addSpriteFrames(plistPath);
    return true;
};

/**
 * A CocoStudio GUI root layer. Same contract as ccs.UILayer (routes touches to
 * child ccs widgets), but also honors visibility and sibling z-order when
 * hit-testing, which the stock 2.2.3 UILayer does not.
 */
LB.UIRoot = ccs.UILayer.extend({
    checkTouchEvent: function (root, touch, event) {
        if (root.isVisible && !root.isVisible()) return false;
        var kids = root.getChildren ? root.getChildren() : null;
        if (kids && kids.length) {
            var list = kids.slice();
            list.sort(function (a, b) {
                return (a.getZOrder ? a.getZOrder() : 0) - (b.getZOrder ? b.getZOrder() : 0);
            });
            for (var i = list.length - 1; i >= 0; i--) {
                if (this.checkTouchEvent(list[i], touch, event)) return true;
            }
        }
        if (!root.onTouchBegan) return false;
        var pass = root.onTouchBegan(touch, event);
        if (root._hitted) {
            this._selectedWidgets.push(root);
            return true;
        }
        return pass;
    }
});

LB.createUILayer = function () {
    var layer = new LB.UIRoot();
    layer.init();
    return layer;
};

/** Create a CocoStudio UI layer (ccs.UILayer wrapper) from an original APK JSON. */
LB.loadUI = function (jsonPath) {
    var widget = ccs.GUIReader.getInstance().widgetFromJsonFile(jsonPath);
    if (!widget) return null;
    // In main_ui.json the context-button widgets carry stale relative-layout margins
    // (computed for another design size), while their x/y are the positions authored
    // in the editor; keep those x/y positions. Other JSONs rely on relative layout.
    if (jsonPath.indexOf("main_ui.json") >= 0) {
        (function disableRelativeLayout(w) {
            if (w.getLayoutType && w.setLayoutType && w.getLayoutType() === ccs.LayoutType.relative) {
                w.setLayoutType(ccs.LayoutType.absolute);
            }
            var kids = w.getChildren ? w.getChildren() : [];
            for (var i = 0; i < kids.length; i++) disableRelativeLayout(kids[i]);
        })(widget);
    }
    var layer = LB.createUILayer();
    layer.addWidget(widget);
    return layer;
};

/** Find all descendants matching name. */
LB.findAll = function (root, name, out) {
    out = out || [];
    if (!root) return out;
    if (root.getName && root.getName() === name) out.push(root);
    var kids = root.getChildren ? root.getChildren() : [];
    for (var i = 0; i < kids.length; i++) LB.findAll(kids[i], name, out);
    return out;
};

/** Return a sprite frame by name or null. */
LB.getFrame = function (name) {
    try { return cc.SpriteFrameCache.getInstance().getSpriteFrame(name); } catch (e) { return null; }
};

/** Depth-first lookup by widget name. */
LB.find = function (root, name) {
    if (!root) return null;
    if (root.getName && root.getName() === name) return root;
    var kids = root.getChildren ? root.getChildren() : [];
    for (var i = 0; i < kids.length; i++) {
        var r = LB.find(kids[i], name);
        if (r) return r;
    }
    return null;
};

/** Depth-first lookup by widget action tag. */
LB.findTag = function (root, tag) {
    if (!root) return null;
    var t = root.getActionTag ? root.getActionTag() : (root.getTag ? root.getTag() : null);
    if (t === tag) return root;
    var kids = root.getChildren ? root.getChildren() : [];
    for (var i = 0; i < kids.length; i++) {
        var r = LB.findTag(kids[i], tag);
        if (r) return r;
    }
    return null;
};

LB.setLabel = function (root, nameOrTag, text) {
    var w = (typeof nameOrTag === "number") ? LB.findTag(root, nameOrTag) : LB.find(root, nameOrTag);
    if (w) {
        if (w.setText) w.setText(String(text));
        else if (w.setTitleText) w.setTitleText(String(text));
    }
    return w;
};

LB.setVisible = function (root, nameOrTag, vis) {
    var w = (typeof nameOrTag === "number") ? LB.findTag(root, nameOrTag) : LB.find(root, nameOrTag);
    if (w) w.setVisible(!!vis);
    return w;
};

/** Bind a tap callback on a ccs widget. */
LB.onTap = function (root, nameOrTag, handler, target) {
    var w = (typeof nameOrTag === "number") ? LB.findTag(root, nameOrTag) : LB.find(root, nameOrTag);
    if (!w) { cc.log("widget not found for tap: " + nameOrTag); return null; }
    w.setTouchEnabled(true);
    w.addTouchEventListener(function (sender, type) {
        if (type === ccs.TouchEventType.ended) handler.call(target || window, sender);
    }, target || window);
    return w;
};

LB.loadImageTexture = function (imageView, imgPath) {
    if (imageView && imageView.loadTexture) imageView.loadTexture(imgPath, ccs.TextureResType.local);
};

/** Fade / zoom in a popup quickly. */
LB.popIn = function (node, dur) {
    if (!node) return;
    dur = dur || 0.12;
    node.setScale(0.86);
    var zoom = cc.EaseBackOut.create(cc.ScaleTo.create(dur, 1));
    if (typeof node.setOpacity === "function" && typeof node.getOpacity === "function") {
        node.setOpacity(0);
        node.runAction(cc.Spawn.create(cc.FadeIn.create(dur), zoom));
    } else if (node.runAction) {
        node.runAction(zoom);
    }
};

LB.fmtTime = function (sec) {
    sec = Math.max(0, Math.floor(sec));
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
};

LB.clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
LB.dist = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return Math.sqrt(dx * dx + dy * dy); };
LB.distSq = function (ax, ay, bx, by) { var dx = ax - bx, dy = ay - by; return dx * dx + dy * dy; };
LB.randInt = function (a, b) { return a + Math.floor(Math.random() * (b - a + 1)); };

/** Format an i18n template the way the native code does (printf %d / %s / %02d). */
LB.formatI18n = function (tpl, args) {
    if (!tpl) return "";
    if (!args || !args.length) return tpl;
    var i = 0;
    return tpl.replace(/%0?(\d*)d|%s|%u/g, function (m, pad) {
        var v = args[i++];
        if (v === undefined) return m;
        if (m === "%s") return String(v);
        var s = String(Math.floor(Number(v)));
        if (pad) { while (s.length < parseInt(pad, 10)) s = "0" + s; }
        return s;
    });
};
