/**
 * Battle scene - renders the original map XML / sprite sheets / CocoStudio HUD on cocos2d-html5.
 */
LB.unitFrame = function (u, anim, idx) {
    var sheet = u.info.sheet;
    var pad = ("00000" + idx).slice(-6);
    if (sheet === "skull" || sheet === "nepenthes") return sheet + "/" + anim + "/" + pad + ".png";
    return sheet + "/" + u.tier + "/" + anim + "/" + pad + ".png";
};

LB.BattleScene = cc.Scene.extend({
    ctor: function (levelId, hard) {
        this._super();
        this.levelId = levelId;
        this.hard = !!hard;
        this.map = LB.Data.loadMap(levelId, hard);
        this.ready = false;
        this.core = null;
        this.fxList = [];
        this._arrows = [];
        this._soundAt = {};
        this._hudCache = {};
        this.camX = this.map.width / 2;
        this.camY = this.map.height / 2;
        this.zoom = 1.0;
        this._drag = null;
        this.moveMode = false;

        var size = cc.Director.getInstance().getWinSize();
        this.bg = cc.LayerColor.create(cc.c4b(18, 12, 8, 255));
        this.addChild(this.bg, 0);

        this.loadingLayer = cc.Node.create();
        this.addChild(this.loadingLayer, 20);
        var lBg = cc.LayerColor.create(cc.c4b(16, 10, 8, 255), 960, 640);
        this.loadingLayer.addChild(lBg);
        var t1 = cc.LabelTTF.create(LB.Data.t("stage_ui_labLottery") ? "战场加载中…" : "战场加载中…", "Microsoft YaHei", 30);
        t1.setPosition(480, 340);
        t1.setColor(cc.c3b(246, 222, 170));
        this.loadingLayer.addChild(t1);
        var t2 = cc.LabelTTF.create(LB.Data.levelById[levelId].name + "  ·  " + (hard ? "困难" : "普通"), "Microsoft YaHei", 20);
        t2.setPosition(480, 296);
        t2.setColor(cc.c3b(190, 166, 130));
        this.loadingLayer.addChild(t2);
        this._loadBar = cc.LayerColor.create(cc.c4b(232, 182, 84, 255), 2, 10);
        this._loadBar.setPosition(480 - 200, 240);
        this.loadingLayer.addChild(this._loadBar);

        this._beginLoad();
    },

    onEnter: function () {
        this._super();
        this.scheduleUpdate();
    },

    _beginLoad: function () {
        var that = this;
        var imgs = LB.Assets.levelImageList(this.map);
        LB.Assets.preloadImages(imgs, function (p) {
            that._loadBar.setContentSize(cc.size(Math.max(2, Math.round(400 * p)), 10));
        }, function () {
            var sheets = LB.Assets.levelSheetList(that.map);
            for (var i = 0; i < sheets.length; i++) LB.Assets.registerSheet(sheets[i]);
            that._buildWorld();
            that._buildHud();
            that._startGame();
        });
    },

    _startGame: function () {
        var that = this;
        var view = this._makeViewHooks();
        this.core = new LB.Core(this.map, view, {});
        // HUD references need core
        this._bindCore();
        // initial camera on player's castle
        var castle = null;
        for (var i = 0; i < this.core.buildings.length; i++) {
            var b = this.core.buildings[i];
            if (b.master === 0 && b.type === LB.TYPE.CASTLE) { castle = b; break; }
        }
        if (castle) { this.camX = castle.x; this.camY = castle.y - 20; }
        this._clampCam();
        this._updateCamera();
        this.loadingLayer.setVisible(false);
        this.ready = true;
        LB.Assets.playMusic(LB.Data.getBgmPath(this.map), true);
        LB.Assets.playEffect("sound/battle_start.ogg");
        if (this.levelId === 101) {
            this.scheduleOnce(function () {
                LB.Toast.show(that, "点击自己的兵营可训练士兵；点「派遣」后再点目标据点即可出兵", 3.2);
            }, 0.8);
        }
        this._refreshHudAll();
    },

    _makeViewHooks: function () {
        var that = this;
        return {
            refreshBuilding: function (b) { that._refreshBuilding(b); },
            onUnitDeploy: function (u) { that._ensureUnitSprite(u); },
            onUnitRemoved: function (u) { that._removeUnitSprite(u); },
            onUnitGarrisoned: function (u, b) { that._removeUnitSprite(u); that._refreshBuilding(b); },
            onUnitAttack: function (a, t, mode) { that._onUnitAttack(a, t, mode); },
            onTowerShoot: function (b, t) { that._onTowerShoot(b, t); },
            onUnitHit: function (u, d) { that._onUnitHit(u); },
            onBuildingHit: function (b) { that._onBuildingHit(b); },
            onBuildingDestroyed: function (b) { that._onBuildingDestroyed(b); },
            onBuildEffect: function (b) { that._onBuildEffect(b); },
            onCaptureEffect: function (b) { that._onCaptureEffect(b); },
            onSkillEffect: function (kind, x, y) { that._onSkillEffect(kind, x, y); },
            onGatewayJump: function (u, from, to) { that._onGatewayJump(u, from, to); },
            onFloatText: function (x, y, txt, type) { that._floatText(x, y, txt, type); },
            onSelect: function (b) { that._onSelect(b); },
            updateHud: function () { that._updateHudCounters(); },
            onGameOver: function (res, stars, time) { that._onGameOver(res, stars, time); },
            onSound: function (name) { that._playSfx(name); },
            toast: function (msg) { LB.Toast.show(that, msg); }
        };
    },

    // ------------------------------------------------------------------ world
    _buildWorld: function () {
        var map = this.map;
        this.world = cc.Node.create();
        this.world.setPosition(0, 0);
        this.addChild(this.world, 1);

        // Terrain tiles (5x5 grid exported by the original level editor: roadXXXXX-<row*5+col>.png)
        var tileW = map.width / 5, tileH = map.height / 5;
        this._tileW = tileW; this._tileH = tileH;
        for (var i = 0; i < 25; i++) {
            var col = i % 5, row = Math.floor(i / 5);
            var s = cc.Sprite.create(map.terrain.tiles[i]);
            if (!s) continue;
            s.setAnchorPoint(0, 0);
            s.setPosition(col * tileW, map.height - (row + 1) * tileH);
            s.setZOrder(-3000);
            this.world.addChild(s);
        }
        // Decoration sprites from level/001.plist & 002.plist
        for (var j = 0; j < map.terrain.entries.length; j++) {
            var e = map.terrain.entries[j];
            var sp = this._spriteFrame(e.name);
            if (!sp) continue;
            sp.setScale(e.scale || 1);
            sp.setRotation(e.rotate || 0);
            sp.setPosition(e.x, e.y);
            sp.setZOrder(-2500 + Math.floor(e.z / 2));
            this.world.addChild(sp);
        }
        // Entity layers
        this._unitLayer = cc.Node.create();
        this.world.addChild(this._unitLayer, 100); // not sorted separately; z within world is absolute
        this._fxLayer = cc.Node.create();
        this.world.addChild(this._fxLayer, 3000);
        this._selRing = cc.Sprite.createWithSpriteFrameName("space_select.png");
        if (this._selRing) {
            this._selRing.setVisible(false);
            this._selRing.setZOrder(2900);
            this.world.addChild(this._selRing);
        }
        // Input layer (below HUD)
        var input = cc.LayerColor.create(cc.c4b(0, 0, 0, 0), 960, 640);
        input.setTouchMode(cc.TOUCH_ONE_BY_ONE);
        input.setTouchEnabled(true);
        this.addChild(input, 5);
        this.inputLayer = input;
        this._bindInput();
    },

    _spriteFrame: function (name) {
        var f = LB.getFrame(name);
        if (!f) { var f0 = LB.getFrame("space.png"); return cc.Sprite.createWithSpriteFrame(f0); }
        return cc.Sprite.createWithSpriteFrame(f);
    },

    _bindInput: function () {
        var that = this;
        var layer = this.inputLayer;
        var drag = null;
        layer.onTouchBegan = function (touch, e) {
            var p = touch.getLocation();
            drag = { sx: p.x, sy: p.y, cx: that.camX, cy: that.camY, moved: false, touch: touch };
            return true;
        };
        layer.onTouchMoved = function (touch, e) {
            if (!drag) return;
            var p = touch.getLocation();
            var dx = p.x - drag.sx, dy = p.y - drag.sy;
            if (!drag.moved && Math.abs(dx) + Math.abs(dy) > 12) drag.moved = true;
            if (drag.moved) {
                that._cameraDragged = true;
                that.camX = drag.cx - dx / that.zoom;
                that.camY = drag.cy - dy / that.zoom;
                that._clampCam();
                that._updateCamera();
            }
        };
        layer.onTouchEnded = function (touch, e) {
            if (!drag) return;
            var p = touch.getLocation();
            var moved = drag.moved;
            drag = null;
            if (!moved) {
                var w = that._screenToWorld(p.x, p.y);
                that._handleTapWorld(w.x, w.y);
            }
        };
        layer.onTouchCancelled = function () { drag = null; };
        // desktop mouse wheel zoom
        if (cc.MouseDispatcher) {
            try {
                layer.setMouseEnabled(true);
                layer.onScrollWheel = function (event) {
                    var delta = event.getWheelDelta ? event.getWheelDelta() : (event._wheelDelta || 0);
                    if (!delta) return;
                    that._zoomBy(delta > 0 ? 1.1 : 0.9);
                };
            } catch (e) { LB.log("mouse wheel setup failed", e); }
        }
    },

    _screenToWorld: function (sx, sy) {
        var wp = this.world.getPosition();
        return { x: (sx - wp.x) / this.zoom, y: (sy - wp.y) / this.zoom };
    },

    _clampCam: function () {
        var vw = 960 / this.zoom, vh = 640 / this.zoom;
        if (vw >= this.map.width) this.camX = this.map.width / 2;
        else this.camX = LB.clamp(this.camX, vw / 2, this.map.width - vw / 2);
        if (vh >= this.map.height) this.camY = this.map.height / 2;
        else this.camY = LB.clamp(this.camY, vh / 2, this.map.height - vh / 2);
    },

    _updateCamera: function () {
        if (!this.world) return;
        this.world.setScale(this.zoom);
        this.world.setPosition(480 - this.camX * this.zoom, 320 - this.camY * this.zoom);
    },

    _zoomBy: function (f) {
        var old = this.zoom;
        this.zoom = LB.clamp(this.zoom * f, 0.55, 1.45);
        if (this.zoom === old) return;
        this._clampCam();
        this._updateCamera();
    },

    // ------------------------------------------------------------------ HUD
    _buildHud: function () {
        var hud = LB.loadUI("gui/uiwork/main_ui.json");
        if (hud) hud.setTouchPriority(-100);
        this.hud = hud;
        if (hud) this.addChild(hud, 10);
        var D = LB.Data;
        // static texts
        LB.setLabel(hud, "lab_clock", "00:00");
        LB.setLabel(hud, "lab_food", "0");
        LB.setLabel(hud, "lab_soldier", "0/150");
        LB.setLabel(hud, "lab_gem", "100");
        var names = {
            "img_info": false, "img_options": false, "img_confirm": false,
            "product_warrior": false, "product_archer": false, "product_giant": false, "product_pause": false,
            "build_tower": false, "build_barrack": false, "build_farm": false,
            "rebuid": false, "moveTo": false, "sell": false, "info": false,
            "btnGm": false, "test11": false, "label_time_warn": false,
            "img_star1": false, "img_star2": false, "img_star3": false
        };
        for (var k in names) LB.setVisible(hud, k, names[k]);
        // online shop currency slots (unnamed ImageViews, identified by action tag)
        var shopSlots = [33408, 33411, 33414, 33417];
        for (var s = 0; s < shopSlots.length; s++) {
            var sw = LB.findTag(hud, shopSlots[s]);
            if (sw) sw.setVisible(false);
        }
        // info & pause panels start parked above the screen (like uMainUI::onEnter)
        var hi = LB.find(hud, "img_info");
        if (hi) hi.setPosition(cc.p(480, 782));
        var ho = LB.find(hud, "img_options");
        if (ho) ho.setPosition(cc.p(480, 900));
        // labels from i18n
        LB.setLabel(hud, "warriorname", D.t("buttons_warriorname"));
        LB.setLabel(hud, "archername", D.t("buttons_archername"));
        LB.setLabel(hud, "giantname", D.t("buttons_giantname"));
        LB.setLabel(hud, "towername", D.t("buttons_towername"));
        LB.setLabel(hud, "barrackname", D.t("buttons_barrackname"));
        LB.setLabel(hud, "farmname", D.t("buttons_farmname"));
        
        LB.setLabel(hud, "infoname", D.t("buttons_infoname"));
        LB.setLabel(hud, "sellname", D.t("buttons_sellname"));
        LB.setLabel(hud, "movetoname", D.t("buttons_movetoname"));
        LB.setLabel(hud, "pausename", D.t("buttons_pausename"));
        LB.setLabel(hud, "rebuildname", D.t("buttons_rebuildname"));
        // popup titles
        LB.setLabel(hud, "lab_confirm_title", D.t("uMainUI_lab_confirm_title"));
        LB.setLabel(hud, "btn_confirm", D.t("uMainUI_btn_confirm"));
        LB.setLabel(hud, "btn_resume", D.t("uMainUI_btn_resume"));
        LB.setLabel(hud, "btn_quit", D.t("uMainUI_btn_quit"));
        LB.setLabel(hud, "btnRestart", D.t("uMainUI_btn_restart"));
        // skill cost labels
        LB.setLabel(hud, "light_stone_num", "20");
        LB.setLabel(hud, "resurge_stone_num", "20");
        LB.setLabel(hud, "speedup_stone_num", "20");
        // hide skill panel icons initially (all shown)
        // pickup item labels from save (kept static)
        var that = this;
        // HUD buttons
        LB.onTap(hud, "btn_zoom_in", function () { that._zoomBy(1.15); });
        LB.onTap(hud, "btn_zoom_out", function () { that._zoomBy(0.87); });
        LB.onTap(hud, "btn_pause", function () { that._togglePause(); });
        LB.onTap(hud, "btn_resume", function () { that._togglePause(); });
        LB.onTap(hud, "btn_quit", function () { that._quitToStage(); });
        LB.onTap(hud, "btnRestart", function () { that._restart(); });
        // build buttons
        LB.onTap(hud, "build_farm", function () { that._onBuild(LB.TYPE.MINE); });
        LB.onTap(hud, "build_barrack", function () { that._onBuild(LB.TYPE.BARRACK); });
        LB.onTap(hud, "build_tower", function () { that._onBuild(LB.TYPE.TOWER); });
        // train buttons
        LB.onTap(hud, "product_warrior", function () { that._onTrain(1); });
        LB.onTap(hud, "product_archer", function () { that._onTrain(2); });
        LB.onTap(hud, "product_giant", function () { that._onTrain(3); });
        // context buttons
        LB.onTap(hud, "moveTo", function () { that._onMoveTo(); });
        LB.onTap(hud, "sell", function () { that._onSell(); });
        LB.onTap(hud, "rebuid", function () { that._onRebuild(); });
        LB.onTap(hud, "info", function () { that._onInfo(); });
        // confirm dialog
        LB.onTap(hud, "btn_confirm", function () { that._confirmYes(); });
        LB.onTap(hud, "btn_confirm_cancel", function () { that._confirmNo(); });
        LB.onTap(hud, "btn_cancel", function () { that._onInfo(); });
        // skills
        LB.onTap(hud, "btnLight", function () { that._onSkillButton("light"); });
        LB.onTap(hud, "btnResurge", function () { that._onSkillButton("resurge"); });
        LB.onTap(hud, "btnSpeedup", function () { that._onSkillButton("speedup"); });
        // keep the info / confirm panels above other hud widgets
        var panel = LB.find(hud, "img_info");
        if (panel && panel.setZOrder) panel.setZOrder(60);
        var opt = LB.find(hud, "img_options");
        if (opt && opt.setZOrder) opt.setZOrder(70);
        var cf = LB.find(hud, "img_confirm");
        if (cf && cf.setZOrder) cf.setZOrder(80);
        this._hideSkillSelects();
    },

    _hideSkillSelects: function () {
        var hud = this.hud;
        if (!hud) return;
        ["light_select", "resurge_select", "speedup_select"].forEach(function (n) {
            var w = LB.find(hud, n);
            if (w) w.setVisible(false);
        });
    },

    _bindCore: function () {
        // create building nodes now that core exists
        for (var i = 0; i < this.core.buildings.length; i++) {
            this._createBuildingNode(this.core.buildings[i]);
        }
        // garrisons visuals
        for (var j = 0; j < this.core.buildings.length; j++) this._refreshBuilding(this.core.buildings[j]);
        // HUD texts for build button costs
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        var hud = this.hud;
        ["build_farm", "build_barrack", "build_tower", "rebuid"].forEach(function (n) {
            var w = LB.find(hud, n);
            if (w) {
                var pn = LB.find(w, "pop_need");
                if (pn) pn.setText(String(need));
            }
        });
        this._refreshHudAll();
    },

    // ------------------------------------------------------------------ building visuals
    _buildingLook: function (b) {
        var core = this.core;
        var color = 0;
        var robot = core.robots[b.master];
        if (robot) color = robot.color % 4; else if (b.master === 999) color = 2;
        var sl = Math.max(0, Math.min(3, Math.floor((b.level || 0) / 5)));
        if (b.destroyed) return { frame: "feixu.png", scale: 0.72, shadow: null };
        switch (b.type) {
            case LB.TYPE.SPACE: return { frame: "space.png", scale: 0.92, shadow: null };
            case LB.TYPE.MINE: return { frame: "mine_" + color + "_" + sl + ".png", scale: 0.85, shadow: 3 };
            case LB.TYPE.TOWER:
                if (b.level < 10) return { frame: "arrowtower_" + Math.min(1, Math.floor(b.level / 5)) + "_0.png", scale: 0.95, shadow: 2 };
                if (b.level < 15) return { frame: "mortar_" + Math.max(0, Math.min(3, Math.floor(b.level / 5) - 1)) + "_0.png", scale: 0.95, shadow: 2 };
                return { frame: "master_" + color + "_0.png", scale: 0.9, shadow: 2 };
            case LB.TYPE.BARRACK: return { frame: "barrack_" + color + "_" + sl + ".png", scale: 0.95, shadow: 1 };
            case LB.TYPE.CASTLE: return { frame: "castle_" + color + "_0.png", scale: 0.95, shadow: 4 };
            case LB.TYPE.BLOCK: return { frame: "block_" + ((b.variety || 0) % 10) + ".png", scale: 0.72, shadow: 5 };
            case LB.TYPE.GATEWAY: return { frame: "gateway.png", scale: 0.62, shadow: null };
            case LB.TYPE.SQUARE: return { frame: "traffic.png", scale: 0.68, shadow: null };
        }
        return { frame: "space.png", scale: 0.8, shadow: null };
    },

    _createBuildingNode: function (b) {
        var node = cc.Node.create();
        node.setPosition(b.x, b.y);
        b.node = node;
        // shadow
        var shadow = cc.Sprite.createWithSpriteFrameName("shadi_" + (b.type === LB.TYPE.CASTLE ? 4 : (b.type === LB.TYPE.BARRACK ? 1 : (b.type === LB.TYPE.TOWER ? 2 : 3))) + ".png");
        if (shadow) {
            shadow.setPosition(0, -8);
            shadow.setScale(0.4);
            shadow.setOpacity(110);
            node.addChild(shadow, -1);
        }
        b._shadow = shadow;
        b._body = cc.Sprite.createWithSpriteFrameName("space.png");
        node.addChild(b._body, 0);
        // hp bar (drawn with two LayerColors)
        var barBg = cc.LayerColor.create(cc.c4b(20, 12, 10, 220), 46, 6);
        barBg.setPosition(-23, 46);
        node.addChild(barBg, 5);
        var barFg = cc.LayerColor.create(cc.c4b(90, 210, 80, 255), 44, 4);
        barFg.setPosition(-22, 47);
        node.addChild(barFg, 6);
        b._barBg = barBg; b._barFg = barFg;
        // garrison sprites container
        var g = cc.Node.create();
        node.addChild(g, -2);
        b._garrisonNode = g;
        // count badge
        var badge = cc.LabelTTF.create("", "Microsoft YaHei", 15);
        badge.setPosition(0, 60);
        badge.setColor(cc.c3b(255, 240, 190));
        node.addChild(badge, 7);
        b._badge = badge;
        // add to world with y-sorted z
        node.setZOrder(Math.round(this.map.height - b.y) + 500);
        this.world.addChild(node);
        b._sig = null;
    },

    _refreshBuilding: function (b) {
        if (!b || !b.node || !this.ready && !this._unitLayer) return;
        var look = this._buildingLook(b);
        var sig = look.frame + "|" + look.scale + "|" + b.master + "|" + b.type + "|" + b.level + "|" + b.destroyed;
        if (b._sig !== sig) {
            b._sig = sig;
            var f = LB.getFrame(look.frame);
            if (!f && look.frame !== "feixu.png") f = LB.getFrame("space.png");
            if (f && b._body) {
                b._body.setDisplayFrame(f);
                b._body.setScale(look.scale);
                b._body.setColor(cc.c3b(255, 255, 255));
            }
            b._body.setVisible(!!f || look.frame === "feixu.png");
            if (b._shadow) {
                var sh = b.destroyed ? null : (look.shadow ? LB.getFrame("shadi_" + look.shadow + ".png") : null);
                if (sh) { b._shadow.setDisplayFrame(sh); b._shadow.setVisible(true); }
                else b._shadow.setVisible(false);
            }
        }
        this._updateBuildingBar(b);
        this._refreshGarrison(b);
    },

    _updateBuildingBar: function (b) {
        if (!b._barBg) return;
        var pct = LB.clamp(b.hp / b.maxHp, 0, 1);
        var show = !b.destroyed && (pct < 0.999 || b.master === 0 || (b._selShow === true));
        if (b.destroyed) show = false;
        b._barBg.setVisible(show);
        b._barFg.setVisible(show);
        var w = Math.max(1, Math.round(44 * pct));
        b._barFg.setContentSize(cc.size(w, 4));
        var col;
        if (b.master === 0) col = pct > 0.5 ? cc.c3b(95, 215, 85) : (pct > 0.25 ? cc.c3b(240, 200, 70) : cc.c3b(235, 85, 70));
        else if (b.master === 999) col = cc.c3b(190, 180, 160);
        else col = pct > 0.5 ? cc.c3b(235, 95, 80) : cc.c3b(240, 160, 70);
        b._barFg.setColor(col);
        // badge text
        if (b._badge) {
            var n = b.troops.length;
            var txt = "";
            if (b.destroyed) txt = "";
            else if (b.type === LB.TYPE.CASTLE || b.type === LB.TYPE.BARRACK || b.type === LB.TYPE.SQUARE || b.type === LB.TYPE.SPACE) {
                if (n > 0) txt = String(n);
            } else if (n > 0) txt = String(n);
            if (b.master === 0 && (b.type === LB.TYPE.SPACE) && b.troops.length < (LB.Data.config.buildings.space.need_soldier || 10)) {
                txt = b.troops.length + "/" + (LB.Data.config.buildings.space.need_soldier || 10);
            }
            if (b._badge.getString() !== txt) b._badge.setString(txt);
            b._badge.setPosition(0, b.destroyed ? 30 : 60);
        }
    },

    _refreshGarrison: function (b) {
        var g = b._garrisonNode;
        if (!g) return;
        g.removeAllChildren(true);
        if (b.destroyed) return;
        var troops = b.troops;
        if (!troops || !troops.length) return;
        var maxShow = b.type === LB.TYPE.CASTLE ? 6 : 5;
        // display heroes first, then a few regular troops
        var shown = 0;
        var sorted = troops.slice().sort(function (a, c) { return (c.isHero ? 1 : 0) - (a.isHero ? 1 : 0); });
        for (var i = 0; i < sorted.length && shown < maxShow; i++) {
            var u = sorted[i];
            if (!u.info) continue;
            if (i >= 4 && !u.isHero && sorted.length > 6) break;
            var f = LB.getFrame(LB.unitFrame(u, "move", 0));
            if (!f) continue;
            var spr = cc.Sprite.createWithSpriteFrame(f);
            var ang = (shown / Math.max(1, Math.min(sorted.length, maxShow))) * Math.PI * 1.5 + 0.6 + (u.id % 5) * 0.13;
            var rad = 26 + (u.id % 4) * 8;
            spr.setPosition(Math.cos(ang) * rad, Math.sin(ang) * rad - 6);
            spr.setScale((u.scale || 0.43) * 1.05);
            if (Math.random() < 0.5) spr.setFlippedX(true);
            if (u.teamId !== 0) spr.setColor(cc.c3b(255, 225, 225));
            spr.setOpacity(230);
            g.addChild(spr, 0);
            shown++;
        }
    },

    // ------------------------------------------------------------------ unit sprites
    _ensureUnitSprite: function (u) {
        if (u._spr || !u.info) return;
        var f = LB.getFrame(LB.unitFrame(u, "move", 0));
        if (!f) return;
        var s = cc.Sprite.createWithSpriteFrame(f);
        s.setScale(u.scale * 1.0);
        s.setPosition(u.x, u.y);
        s._frameName = LB.unitFrame(u, "move", 0);
        this.world.addChild(s);
        u._spr = s;
        this._placeUnitSprite(u, 0);
    },

    _removeUnitSprite: function (u) {
        if (u._spr) {
            u._spr.removeFromParent(true);
            u._spr = null;
        }
    },

    _placeUnitSprite: function (u, dt) {
        var s = u._spr;
        if (!s) return;
        s.setPosition(u.x, u.y);
        s.setZOrder(Math.round(this.map.height - u.y) + 501);
        if (u.facing) s.setFlippedX(u.facing < 0);
        // choose animation frame
        var anim = "move", idx = 0;
        if (u._attackUntil && u._attackUntil > this.core.time) {
            anim = "attack";
            var ap = 1 - (u._attackUntil - this.core.time) / 0.32;
            idx = Math.floor(ap * 4);
        } else if (u.moving) {
            idx = Math.floor((this.core.time * 9 + u.id * 1.7) % 8);
        }
        var frame = null;
        for (var tries = 0; tries < 4 && !frame; tries++) {
            var n = LB.unitFrame(u, anim, Math.max(0, idx - tries));
            frame = LB.getFrame(n);
            if (frame) { if (s._frameName !== n) { s.setDisplayFrame(frame); s._frameName = n; } break; }
        }
        // speed buff glow
        if (u.speedBuffUntil && u.speedBuffUntil > this.core.time) s.setColor(cc.c3b(180, 235, 255));
        else s.setColor(cc.c3b(255, 255, 255));
    },

    _syncUnits: function () {
        if (!this.core) return;
        var units = this.core.units;
        for (var i = 0; i < units.length; i++) {
            var u = units[i];
            if (!u._spr) this._ensureUnitSprite(u);
            this._placeUnitSprite(u, 0.016);
        }
        // refresh badge of selected / hovered? cheap: update bars for buildings occasionally
        if (Math.floor(this.core.time * 2) !== this._lastBarTick) {
            this._lastBarTick = Math.floor(this.core.time * 2);
            for (var j = 0; j < this.core.buildings.length; j++) this._updateBuildingBar(this.core.buildings[j]);
        }
    },

    // ------------------------------------------------------------------ fx
    _floatText: function (x, y, txt, type) {
        var lab = cc.LabelTTF.create(String(txt), "Microsoft YaHei", type === "food" ? 18 : 17);
        lab.setColor(type === "food" ? cc.c3b(255, 228, 120) : cc.c3b(170, 230, 255));
        lab.setPosition(x, y);
        lab.setZOrder(2500);
        this._fxLayer.addChild(lab);
        lab.runAction(cc.Sequence.create(
            cc.Spawn.create(cc.MoveBy.create(0.9, cc.p(0, 38)), cc.FadeOut.create(0.9)),
            cc.CallFunc.create(function () { lab.removeFromParent(true); })
        ));
    },

    _spawnArrow: function (x1, y1, x2, y2, color) {
        var dx = x2 - x1, dy = y2 - y1;
        var len = Math.sqrt(dx * dx + dy * dy);
        var dur = Math.max(0.08, Math.min(0.3, len / 900));
        var ln = cc.LayerColor.create(color || cc.c4b(255, 236, 170, 255), 16, 3);
        ln.ignoreAnchorPointForPosition(false);
        ln.setAnchorPoint(0.5, 0.5);
        ln.setPosition(x1, y1);
        ln.setRotation(Math.atan2(dy, dx) * 180 / Math.PI);
        ln.setZOrder(2400);
        this._fxLayer.addChild(ln);
        ln.runAction(cc.Sequence.create(
            cc.MoveTo.create(dur, cc.p(x2, y2)),
            cc.CallFunc.create(function () { ln.removeFromParent(true); })
        ));
    },

    _ring: function (x, y, color, scaleFrom, scaleTo, dur) {
        var sp = cc.Sprite.createWithSpriteFrameName("space_select.png");
        if (!sp) return;
        sp.setPosition(x, y);
        sp.setScale(scaleFrom);
        sp.setColor(color || cc.c3b(255, 230, 140));
        sp.setOpacity(235);
        sp.setZOrder(2300);
        this._fxLayer.addChild(sp);
        sp.runAction(cc.Sequence.create(
            cc.Spawn.create(cc.ScaleTo.create(dur, scaleTo), cc.FadeOut.create(dur)),
            cc.CallFunc.create(function () { sp.removeFromParent(true); })
        ));
    },

    _onSelect: function (b) {
        // ring
        if (this._selRing) {
            if (b && !b.destroyed) {
                var look = this._buildingLook(b);
                this._selRing.setVisible(true);
                this._selRing.setPosition(b.x, b.y - 6);
                this._selRing.setScale(Math.max(0.7, look.scale * 1.25));
                this._selRing.setColor(cc.c3b(255, 236, 150));
            } else this._selRing.setVisible(false);
        }
        if (this.moveMode) {
            // selection changed while targeting: keep target logic
        }
        var info = LB.find(this.hud, "img_info");
        if (info && info.isVisible()) info.setVisible(false);
        if (info) info.setPosition(cc.p(480, 782));
        this._refreshContextButtons();
        this._refreshHudAll();
    },

    _onUnitAttack: function (a, t, mode) {
        if (!a) return;
        a._attackUntil = this.core.time + 0.32;
        if (!a._spr) this._ensureUnitSprite(a);
        var ranged = (a.kind === 2 || a.kind === 4 || (a.kind >= 6 && a.range >= 60));
        if (a.kind === LB.KIND.DRAGON || a.kind === LB.KIND.WIZARD) ranged = true;
        var tx = t ? t.x : a.x, ty = t ? t.y : a.y;
        if (mode === "building" && t) { tx = t.x; ty = t.y + 12; }
        if (ranged) {
            this._spawnArrow(a.x, a.y + 12, tx, ty, a.kind === LB.KIND.WIZARD ? cc.c4b(190, 130, 255, 255) : cc.c4b(255, 238, 180, 255));
        }
        if (a.kind === 1) this._playSfx("war_attack_1");
        else if (a.kind === 2) this._playSfx("archer_attack_1");
        else if (a.kind === 3) this._playSfx("duzi_attack_1");
        else if (a.kind === 4) this._playSfx("skull_attack_1");
        else this._playSfx("wizard_attack");
    },

    _onTowerShoot: function (b, t) {
        this._spawnArrow(b.x, b.y + 28, t.x, t.y + 10, cc.c4b(255, 226, 150, 255));
        this._playSfx("town_attack_0");
    },

    _onUnitHit: function (u) {
        if (!u._spr) return;
        u._spr.stopActionByTag ? null : null;
        u._spr.setColor(cc.c3b(255, 140, 120));
        var that = this;
        if (u._hitTimer) clearTimeout(u._hitTimer);
        // color reset handled next frame by _placeUnitSprite (which sets white), so flash via opacity blink
    },

    _onBuildingHit: function (b) {
        this._updateBuildingBar(b);
        if (b._body) {
            b._body.setColor(cc.c3b(255, 185, 170));
            b._hitFlash = this.core.time;
        }
    },

    _onBuildingDestroyed: function (b) {
        this._refreshBuilding(b);
        this._ring(b.x, b.y, cc.c3b(255, 170, 90), 0.8, 2.2, 0.45);
        this._floatText(b.x, b.y + 40, "摧毁!", "army");
        if (this.moveMode && this._moveTargetingSrc) { /* keep mode */ }
    },

    _onBuildEffect: function (b) {
        this._ring(b.x, b.y, cc.c3b(150, 255, 160), 0.8, 2.0, 0.5);
        this._refreshBuilding(b);
    },

    _onCaptureEffect: function (b) {
        this._ring(b.x, b.y, cc.c3b(255, 236, 150), 0.7, 2.3, 0.55);
        this._refreshBuilding(b);
        if (this.core.selected === b) this._refreshContextButtons();
    },

    _onSkillEffect: function (kind, x, y) {
        var col = kind === "light" ? cc.c3b(160, 255, 220) : (kind === "resurge" ? cc.c3b(200, 170, 255) : cc.c3b(140, 220, 255));
        this._ring(x, y, col, 0.9, 3.4, 0.7);
        var names = { light: "圣光", resurge: "征兵", speedup: "加速" };
        var lab = cc.LabelTTF.create(names[kind] || kind, "Microsoft YaHei", 24);
        lab.setColor(col);
        lab.setPosition(x, y + 50);
        lab.setZOrder(2600);
        this._fxLayer.addChild(lab);
        lab.runAction(cc.Sequence.create(cc.Spawn.create(cc.MoveBy.create(0.7, cc.p(0, 30)), cc.FadeOut.create(0.7)), cc.CallFunc.create(function () { lab.removeFromParent(true); })));
    },

    _onGatewayJump: function (u, from, to) {
        this._ring(from.x, from.y, cc.c3b(160, 220, 255), 0.6, 1.6, 0.35);
        this._ring(to.x, to.y, cc.c3b(160, 220, 255), 0.6, 1.8, 0.45);
        this._playSfx("pop_meun");
    },

    // ------------------------------------------------------------------ HUD logic
    _slidePanel: function (panel, fromY, toY, dur, onDone) {
        if (!panel) { if (onDone) onDone(); return; }
        panel.stopAllActions();
        panel.setPosition(cc.p(480, fromY));
        var move = cc.MoveTo.create(dur || 0.26, cc.p(480, toY));
        var act = cc.EaseBounceOut ? cc.EaseBounceOut.create(move) : move;
        if (onDone) panel.runAction(cc.Sequence.create(act, cc.CallFunc.create(onDone)));
        else panel.runAction(act);
    },

    _togglePause: function () {
        if (!this.core || this.core.over) return;
        var opt = LB.find(this.hud, "img_options");
        var that = this;
        if (this.core.paused) {
            this.core.paused = false;
            LB.Assets.resumeMusic();
            this._slidePanel(opt, 540, 900, 0.2, function () { opt.setVisible(false); });
        } else {
            this.core.paused = true;
            LB.Assets.pauseMusic();
            opt.setVisible(true);
            this._slidePanel(opt, 900, 540, 0.3);
            var info = LB.find(this.hud, "img_info");
            if (info) { info.setVisible(false); info.setPosition(cc.p(480, 782)); }
        }
        this._refreshContextButtons();
    },

    _quitToStage: function () {
        LB.Assets.stopMusic();
        cc.Director.getInstance().replaceScene(cc.TransitionFade.create(0.3, LB.StageScene.create()));
    },

    _restart: function () {
        LB.Assets.stopMusic();
        cc.Director.getInstance().replaceScene(cc.TransitionFade.create(0.25, LB.BattleScene.create(this.levelId, this.hard)));
    },

    _refreshContextButtons: function () {
        var hud = this.hud, core = this.core, b = core ? core.selected : null;
        var names = ["product_warrior", "product_archer", "product_giant", "build_tower", "build_barrack", "build_farm", "rebuid", "moveTo", "sell", "info"];
        var show = {};
        if (hud) {
            var paused = core && core.paused;
            if (b && !paused && !core.over) {
                var mine = (b.master === 0);
                var cfgNeed = LB.Data.config.buildings.space.need_soldier || 10;
                if (mine && !b.destroyed) {
                    if (b.type === LB.TYPE.SPACE) {
                        show.build_tower = show.build_barrack = show.build_farm = true;
                    }
                    if (b.type === LB.TYPE.BARRACK) {
                        show.product_warrior = show.product_archer = show.product_giant = true;
                    }
                    if (b.type === LB.TYPE.MINE || b.type === LB.TYPE.TOWER || b.type === LB.TYPE.BARRACK) show.sell = true;
                    if (core.troopsCount(b, 0) > 0) show.moveTo = true;
                    show.info = true;
                } else if (b.destroyed) {
                    if (core.troopsCount(b, 0) >= cfgNeed) show.rebuid = true;
                    show.info = true;
                } else {
                    show.info = true;
                }
            }
        }
        for (var i = 0; i < names.length; i++) LB.setVisible(hud, names[i], !!show[names[i]]);
        // highlight train + skill buttons
        if (b && mine && b.type === LB.TYPE.BARRACK) { /* noop */ }
        if (b && core && b.master === 0 && b.type === LB.TYPE.BARRACK) {
            var map = { product_warrior: 1, product_archer: 2, product_giant: 3 };
            for (var n in map) {
                var btn = LB.find(hud, n);
                if (btn) btn.setColor(b.produceType === map[n] ? cc.c3b(255, 255, 255) : cc.c3b(140, 140, 140));
            }
        }
    },

    _refreshHudAll: function () {
        if (!this.hud || !this.core) return;
        this._refreshContextButtons();
        this._updateHudCounters();
        this._refreshSkillButtons();
    },

    _refreshSkillButtons: function () {
        var hud = this.hud;
        if (!hud) return;
        var mode = this.core ? this.core.skillMode : null;
        var pairs = { light: "light_select", resurge: "resurge_select", speedup: "speedup_select" };
        for (var k in pairs) {
            var w = LB.find(hud, pairs[k]);
            if (w) w.setVisible(mode === k);
        }
        ["btnLight", "btnResurge", "btnSpeedup"].forEach(function (n) {
            var w = LB.find(hud, n);
            if (w) w.setColor(cc.c3b(255, 255, 255));
        });
    },

    _updateHudCounters: function () {
        if (!this.core || !this.hud) return;
        var core = this.core, hud = this.hud, me = core.robots[0];
        if (!me) return;
        var clock = LB.fmtTime(core.timeLeft);
        if (this._hudCache.clock !== clock) { this._hudCache.clock = clock; LB.setLabel(hud, "lab_clock", clock); }
        var food = String(Math.floor(me.food));
        if (this._hudCache.food !== food) { this._hudCache.food = food; LB.setLabel(hud, "lab_food", food); }
        var stones = String(me.stones);
        if (this._hudCache.gem !== stones) { this._hudCache.gem = stones; LB.setLabel(hud, "lab_gem", stones); }
        var total = core.totalTroopsOf(0);
        var sol = total + "/" + LB.Tables.DROP_CAP;
        if (this._hudCache.sol !== sol) { this._hudCache.sol = sol; LB.setLabel(hud, "lab_soldier", sol); }
        var warn = LB.find(hud, "label_time_warn");
        if (warn) {
            if (core.timeLeft <= 10 && core.timeLeft > 0) {
                warn.setVisible(true);
                var sec = Math.ceil(core.timeLeft);
                var txt = String(sec);
                if (warn.getStringValue() !== txt) warn.setText(txt);
            } else if (warn.isVisible()) warn.setVisible(false);
        }
        // dynamic context (troop counts while targeting etc.)
        if (Math.floor(core.time * 2) !== this._ctxTick) {
            this._ctxTick = Math.floor(core.time * 2);
            this._refreshContextButtons();
            // refresh info panel values if open
            var info = LB.find(hud, "img_info");
            if (info && info.isVisible() && core.selected) this._fillInfo(core.selected);
        }
    },

    _onBuild: function (type) {
        var core = this.core, b = core.selected;
        if (!b) return;
        var err = core.buildOnSpace(b, type);
        if (err) LB.Toast.show(this, err);
        this._refreshHudAll();
    },

    _onTrain: function (kind) {
        var core = this.core, b = core.selected;
        if (!b) return;
        if (!core.setProduceType(b, kind)) return;
        this._refreshContextButtons();
    },

    _onMoveTo: function () {
        var core = this.core, b = core.selected;
        if (!b) return;
        if (this.moveMode) { this.moveMode = false; LB.Toast.show(this, "已取消派遣"); return; }
        if (core.troopsCount(b, 0) <= 0) { LB.Toast.show(this, "该建筑没有可派遣的士兵"); return; }
        this.moveMode = true;
        LB.Assets.playEffect("sound/moveto_btn.ogg");
        LB.Toast.show(this, "请点击目标据点/建筑，派兵前往");
        if (this._selRing) this._selRing.setColor(cc.c3b(120, 255, 140));
    },

    _onSell: function () {
        var core = this.core, b = core.selected;
        if (!b) return;
        var cfg = LB.Data.config.buildings[LB.TYPE.NAMES[b.type]] || {};
        var refund = Math.round((cfg.sale || 30) * (1 + 0.15 * b.level));
        this._pendingSell = b;
        LB.setLabel(this.hud, "lab_confirm_info", LB.Data.t("uMainUI_lab_confirm_info", refund));
        this._refreshContextButtons();
        LB.setVisible(this.hud, "img_confirm", true);
        var cf = LB.find(this.hud, "img_confirm");
        if (cf) {
            cf.setOpacity(255);
            cf.setScale(0.92);
            cf.runAction(cc.EaseBackOut.create(cc.ScaleTo.create(0.12, 1)));
        }
    },

    _confirmYes: function () {
        LB.setVisible(this.hud, "img_confirm", false);
        if (this._pendingSell) {
            var err = this.core.sellBuilding(this._pendingSell);
            if (err) LB.Toast.show(this, err);
            this._pendingSell = null;
        }
        this._refreshHudAll();
    },

    _confirmNo: function () {
        LB.setVisible(this.hud, "img_confirm", false);
        this._pendingSell = null;
    },

    _onRebuild: function () {
        var core = this.core, b = core.selected;
        if (!b) return;
        var err = core.rebuildBuilding(b);
        if (err) LB.Toast.show(this, err);
        this._refreshHudAll();
    },

    _onInfo: function () {
        var core = this.core, b = core.selected;
        var info = LB.find(this.hud, "img_info");
        if (!info) return;
        if (info.isVisible()) {
            this._slidePanel(info, info.getPosition().y, 782, 0.16, function () { info.setVisible(false); });
            return;
        }
        if (!b) { LB.Toast.show(this, "请先选择一个建筑"); return; }
        info.setVisible(true);
        this._fillInfo(b);
        this._slidePanel(info, 782, 469, 0.26);
    },

    _typeName: function (b) {
        var map = { 1: "地基", 2: "农场", 3: "箭塔", 4: "兵营", 5: "主堡", 6: "雕像", 7: "跳板", 8: "广场" };
        if (b.destroyed) return "废墟";
        if (b.type === 5) return "主堡";
        return map[b.type] || "建筑";
    },

    _fillInfo: function (b) {
        var hud = this.hud;
        var D = LB.Data;
        var lv = b.level || 1;
        LB.setLabel(hud, "lab_info", this._typeName(b) + "  Lv." + lv);
        LB.setLabel(hud, "lab_enengy", D.t("ui_info_energy") + " " + b.energy);
        LB.setLabel(hud, "lab_strength", D.t("ui_info_strength") + " " + b.strength);
        LB.setLabel(hud, "lab_speed", D.t("ui_info_vigor") + " " + b.vigor);
        var pb1 = LB.find(hud, "progressbar_energy");
        var pb2 = LB.find(hud, "progressbar_strength");
        var pb3 = LB.find(hud, "progressbar_speed");
        if (pb1) pb1.setPercent(LB.clamp(b.energy, 0, 100));
        if (pb2) pb2.setPercent(LB.clamp(b.strength, 0, 100));
        if (pb3) pb3.setPercent(LB.clamp(b.vigor, 0, 100));
        var desc = "";
        if (b.type === 5) desc = D.t("ui_info_castle", Math.floor(this.core.time), Math.max(0, Math.floor(this.core.timeLeft)));
        else if (b.type === 8) desc = D.t("ui_info_square");
        else if (b.type === 6) desc = D.t("ui_info_block");
        else if (b.type === 7) desc = D.t("ui_info_gateway");
        else if (b.type === 1) {
            var top = (b.strength >= b.vigor && b.strength >= b.energy) ? "2" : ((b.energy >= b.vigor) ? "3" : "4");
            if (b.energy >= 90 && b.vigor >= 90) top = "1";
            desc = D.t("ui_info_other_" + top);
        } else if (b.type === 2) desc = "农场：每 5 秒产出食物，产率随「活力」和等级提升。";
        else if (b.type === 3) desc = "箭塔：自动攻击进入范围的敌人，「力量」越高伤害越高。";
        else if (b.type === 4) desc = "兵营：消耗食物训练士兵，点击下方兵种可切换训练类型。";
        else desc = "已被摧毁的废墟，派驻士兵后可重建。";
        desc = desc.replace(/\$/g, "\n");
        var infoLab = LB.find(hud, "label_info");
        if (infoLab) infoLab.setText(desc);
    },

    _onSkillButton: function (kind) {
        var core = this.core;
        if (!core || core.over || core.paused) return;
        if (core.skillMode === kind) { core.skillMode = null; this._refreshSkillButtons(); LB.Toast.show(this, "已取消"); return; }
        core.skillMode = kind;
        LB.Assets.playEffect("sound/click_1.ogg");
        this._refreshSkillButtons();
        var tips = { light: "圣光：点击自己的建筑，恢复建筑与周围友军生命", resurge: "征兵：点击自己的建筑，召唤 10 个骷髅战士", speedup: "加速：点击自己的建筑，周围友军加速 15 秒" };
        LB.Toast.show(this, tips[kind] + "（消耗 20 宝石）");
    },

    _handleTapWorld: function (wx, wy) {
        if (!this.core || this.core.over || this.core.paused) return;
        var hit = this._pickBuilding(wx, wy);
        if (this.moveMode) {
            if (hit) {
                var src = this.core.selected;
                var err = this.core.sendTroops(src, hit.id);
                if (err) LB.Toast.show(this, err);
                this.moveMode = false;
                if (this._selRing) this._selRing.setColor(cc.c3b(255, 236, 150));
                this._onSelect(this.core.selected);
            } else {
                LB.Toast.show(this, "请点击目标建筑");
            }
            return;
        }
        if (this.core.skillMode) {
            if (hit && hit.master === 0) {
                var err2 = this.core.castSkill(this.core.skillMode, hit);
                if (err2) LB.Toast.show(this, err2);
                else { this.core.skillMode = null; this._refreshSkillButtons(); }
            } else {
                LB.Toast.show(this, "请点击自己的建筑");
            }
            return;
        }
        if (hit) {
            this.core.selectBuilding(hit);
            LB.Assets.playEffect("sound/click_5.ogg");
        } else {
            this.core.selectBuilding(null);
        }
    },

    _pickBuilding: function (wx, wy) {
        var best = null, bestD = 9999;
        var list = this.core.buildings;
        for (var i = 0; i < list.length; i++) {
            var b = list[i];
            var r = b.type === LB.TYPE.CASTLE ? 62 : 46;
            var d = LB.dist(wx, wy, b.x, b.y);
            if (d < r && d < bestD) { bestD = d; best = b; }
        }
        return best;
    },

    _playSfx: function (name) {
        if (!name) return;
        var now = Date.now();
        if (this._soundAt[name] && now - this._soundAt[name] < 220) return;
        this._soundAt[name] = now;
        LB.Assets.playEffect("sound/" + name + ".ogg");
    },

    // ------------------------------------------------------------------ game over
    _onGameOver: function (result, stars, time) {
        if (this._overShown) return;
        this._overShown = true;
        this.moveMode = false;
        if (this.core.selected) this.core.selectBuilding(null);
        LB.Assets.stopMusic();
        LB.Assets.playEffect(result === 1 ? "sound/shengli.ogg" : "sound/shibai.ogg");
        if (result === 1) {
            LB.Store.recordVictory(this.levelId, this.hard, time, stars);
            var saveD = LB.Store.load();
            if (saveD) { saveD.stones = (saveD.stones || 0) + 10 + stars * 10; LB.Store.save(); }
            this._showVictory(stars, time);
        } else {
            this._showLost();
        }
    },

    _showVictory: function (stars, time) {
        var that = this;
        var root = cc.Node.create();
        var dim = LB.makeBlocker(null, null, -150);
        dim.setColor(cc.c3b(0, 0, 0));
        dim.setOpacity(150);
        root.addChild(dim, 0);
        var panel = LB.loadUI("gui/uiwork/victory.json");
        if (panel) {
            panel.setTouchPriority(-200);
            root.addChild(panel, 1);
            LB.setLabel(panel, "lab_time", LB.Data.t("victory_lab_time", Math.floor(time / 60), Math.floor(time % 60)));
            LB.setLabel(panel, "lab_rank", "战绩排名 : 本地");
            LB.setLabel(panel, "lab_gems", LB.Data.t("victory_lab_gems", 10 + stars * 10));
            LB.setVisible(panel, "img_hero_1", false);
            LB.setVisible(panel, "img_hero_2", false);
            LB.setVisible(panel, "img_hero_3", false);
            LB.setVisible(panel, "btnLike", false);
            LB.setVisible(panel, "btnVideo", false);
            LB.setLabel(panel, "btn_Restart", LB.Data.t("victory_btnRestart"));
            LB.setLabel(panel, "btn_continue", LB.Data.t("victory_btnContinue"));
            LB.onTap(panel, "btn_Restart", function () { that._restart(); });
            LB.onTap(panel, "btn_continue", function () { that._quitToStage(); });
        }
        // three big stars
        for (var i = 0; i < 3; i++) {
            var s = cc.Sprite.create("gui/uiwork/victoryUI/victory_" + (i < stars ? "3" : "4") + ".png");
            if (s) {
                s.setPosition(480 + (i - 1) * 108, 452);
                s.setScale(0.78);
                if (i >= stars) s.setColor(cc.c3b(90, 90, 90));
                root.addChild(s, 2);
            }
        }
        this.addChild(root, 30);
        LB.popIn(panel);
    },

    _showLost: function () {
        var that = this;
        var root = cc.Node.create();
        var dim = LB.makeBlocker(null, null, -150);
        dim.setColor(cc.c3b(0, 0, 0)); dim.setOpacity(150);
        root.addChild(dim, 0);
        var panel = LB.loadUI("gui/uiwork/lost.json");
        if (panel) {
            panel.setTouchPriority(-200);
            root.addChild(panel, 1);
            LB.setLabel(panel, "btnQuit", LB.Data.t("lost_btnQuit"));
            LB.setLabel(panel, "btnTryAgain", LB.Data.t("lost_btnTryAgain"));
            LB.setVisible(panel, "lab_upgrade", false);
            var upBtn = LB.find(panel, "btnUpgrade");
            if (upBtn) upBtn.setVisible(false);
            if (upBtn && upBtn.getParent && upBtn.getParent() && upBtn.getParent().setVisible) upBtn.getParent().setVisible(false);
            LB.onTap(panel, "btnQuit", function () { that._quitToStage(); });
            LB.onTap(panel, "btnTryAgain", function () { that._restart(); });
        }
        this.addChild(root, 30);
        LB.popIn(panel);
    },

    // ------------------------------------------------------------------ frame update
    update: function (dt) {
        if (!this.ready || !this.core) return;
        if (dt > 0.1) dt = 0.1;
        this.core.update(dt);
        this._syncUnits();
        // reset building hit flashes
        var now = this.core.time;
        if (this._flashTick !== Math.floor(now * 10)) {
            this._flashTick = Math.floor(now * 10);
            for (var i = 0; i < this.core.buildings.length; i++) {
                var b = this.core.buildings[i];
                if (b._body && b._hitFlash && now - b._hitFlash > 0.12) b._body.setColor(cc.c3b(255, 255, 255));
            }
        }
    }
});

LB.BattleScene.create = function (id, hard) { return new LB.BattleScene(id, hard); };
