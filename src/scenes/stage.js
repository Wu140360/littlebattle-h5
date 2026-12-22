/**
 * Stage scene - level selection map (uses original leveldisplay.json CocoStudio UI)
 * and the pre-battle briefing panel (uses original tobattle.json).
 */
LB.StageScene = cc.Scene.extend({
    ctor: function () {
        this._super();
        this._size = cc.Director.getInstance().getWinSize();
        this.addChild(cc.LayerColor.create(cc.c4b(20, 12, 9, 255)));

        this.ui = LB.loadUI("gui/uiwork/leveldisplay.json");
        if (this.ui) {
            // let the world map (rendered below the UI layer) show through the root panel
            var rootW = LB.find(this.ui, "mypanel") || (this.ui.getRootWidget ? this.ui.getRootWidget() : null);
            if (rootW && rootW.setBackGroundColorType && ccs.LayoutBackGroundColorType) {
                rootW.setBackGroundColorType(ccs.LayoutBackGroundColorType.none);
            }
            this.ui.setTouchPriority(-100);
            this.addChild(this.ui, 3);
        }

        this._modalRoot = cc.Node.create();
        this.addChild(this._modalRoot, 100);

        this._initTexts();
        this._initMap();
        this._initLevelNodes();
        this._initButtons();

        LB.Assets.playMusic("sound/stageui.ogg", true);
    },

    _initTexts: function () {
        var D = LB.Data;
        LB.setLabel(this.ui, "shop", D.t("stage_ui_shop"));
        LB.setLabel(this.ui, "enhance", D.t("stage_ui_strength"));
        LB.setLabel(this.ui, "achievement", D.t("stage_ui_achievement"));
        LB.setLabel(this.ui, "labHero", D.t("stage_ui_hero"));
        LB.setLabel(this.ui, "labLottery", D.t("stage_ui_labLottery"));
        LB.setLabel(this.ui, "labHit123", D.t("stage_ui_labHit123"));
        LB.setLabel(this.ui, "starsum", LB.Store.totalStars() + "/90");
        LB.setLabel(this.ui, "stonesum", LB.Store.load().stones);
        // Original CocoStudio TextField is replaced by a plain label (same slot on the top bar).
        var nameField = LB.find(this.ui, "fieldChanger");
        if (nameField) nameField.setVisible(false);
        var labHit = LB.find(this.ui, "labHit123");
        if (labHit) labHit.setPosition(cc.p(206, 616));
        var btnChanger = LB.find(this.ui, "btnChanger");
        if (btnChanger) btnChanger.setPosition(cc.p(478, 612));
        var btnStudio = LB.find(this.ui, "btnStudio");
        if (btnStudio) {
            btnStudio.setPosition(cc.p(170, 610));
            var logoHit = LB.find(btnStudio, "imgLogoHit");
            if (logoHit) logoHit.setVisible(false);
        }
        var nameLab = cc.LabelTTF.create(LB.Store.load().name, "Microsoft YaHei", 18);
        nameLab.setPosition(342, 616);
        nameLab.setColor(cc.c3b(255, 236, 190));
        this.addChild(nameLab, 50);
        this._nameLab = nameLab;
        // hide online-only widgets
        LB.setVisible(this.ui, "btnOnSale", false);
        LB.setVisible(this.ui, "have_new_achieve", false);
        LB.setVisible(this.ui, "img_have_hero", false);
        LB.setVisible(this.ui, "img_have_lottry", false);
        LB.setVisible(this.ui, "btnChongzhi", false);
        LB.setVisible(this.ui, "btnChongzhiEx", false);
        this._updateSoundIcons();
    },

    _updateSoundIcons: function () {
        if (LB.find(this.ui, "sound_closed")) LB.find(this.ui, "sound_closed").setVisible(!LB.Store.getSetting("sound"));
        if (LB.find(this.ui, "music_closed")) LB.find(this.ui, "music_closed").setVisible(!LB.Store.getSetting("music"));
    },

    _initMap: function () {
        // Native code manages the world map as a draggable panel. We keep the original
        // bigmap / level-node widgets from leveldisplay.json and drive panning ourselves.
        var scol = LB.find(this.ui, "scolPanel");
        var inner = scol ? scol.getInnerContainer() : null;
        this._mapLayer = cc.Node.create();
        this._mapLayer.setPosition(cc.p(0, 0));
        this.addChild(this._mapLayer, 1);
        this._mapOffset = 0;
        this._mapMinOffset = -430;

        // re-parent bigmaps and level markers out of the CocoStudio scroll view
        var names = ["bigmap01", "bigmap02", "bigmap03", "bigmap04"];
        for (var i = 0; i < 30; i++) names.push("map" + ("00" + (101 + i)).slice(-5));
        for (var j = 0; j < names.length; j++) {
            var w = scol ? LB.find(scol, names[j]) : null;
            if (!w) continue;
            var pos = w.getPosition();
            if (inner) {
                // widgets inside ScrollView are positioned relative to inner container
                w.removeFromParent(false);
                w.setPosition(pos);
                this._mapLayer.addChild(w, w.getZOrder ? w.getZOrder() : 0);
            }
        }
        if (scol) scol.setVisible(false);

        var that = this;
        var touch = cc.LayerColor.create(cc.c4b(0, 0, 0, 0), 960, 640);
        touch.setTouchMode(cc.TOUCH_ONE_BY_ONE);
        touch.setTouchEnabled(true);
        this.addChild(touch, 2);
        this._mapTouch = touch;
        var startX = 0, startY = 0, startOffset = 0, dragging = false, active = false;
        touch.onTouchBegan = function (t, e) {
            var p = t.getLocation();
            startX = p.x; startY = p.y; startOffset = that._mapOffset; dragging = false; active = true;
            return true;
        };
        touch.onTouchMoved = function (t, e) {
            if (!active) return;
            var p = t.getLocation();
            var dx = p.x - startX;
            if (Math.abs(dx) > 10) dragging = true;
            if (dragging) {
                that._setMapOffset(startOffset + dx);
            }
        };
        touch.onTouchEnded = function (t, e) {
            if (!active) return;
            active = false;
            if (dragging) return;
            var p = t.getLocation();
            that._hitLevel(p.x, p.y);
        };
        touch.onTouchCancelled = function () { active = false; };
        // drag with the mouse too (desktop)
        if (cc.MouseDispatcher) {
            touch.setMouseEnabled(true);
            touch.onMouseDown = function (e) { var p = e.getLocation(); startX = p.x; startOffset = that._mapOffset; dragging = false; active = true; };
            touch.onMouseUp = function (e) {
                if (!active) return;
                active = false;
                if (dragging) return;
                var p = e.getLocation();
                that._hitLevel(p.x, p.y);
            };
            touch.onMouseMove = function (e) {
                if (!active) return;
                var p = e.getLocation();
                var dx = p.x - startX;
                if (Math.abs(dx) > 10) dragging = true;
                if (dragging) that._setMapOffset(startOffset + dx);
            };
        }
    },

    _setMapOffset: function (x) {
        this._mapOffset = LB.clamp(x, this._mapMinOffset, 0);
        this._mapLayer.setPosition(cc.p(this._mapOffset, 0));
    },

    _hitLevel: function (x, y) {
        var cx = x - this._mapOffset;
        var levels = LB.Data.levels;
        var best = null, bestD = 46;
        for (var i = 0; i < levels.length; i++) {
            var node = this._levelNodes && this._levelNodes[levels[i].id];
            if (!node) continue;
            var p = node.getPosition();
            var d = LB.dist(cx, y, p.x, p.y);
            if (d < bestD) { bestD = d; best = levels[i].id; }
        }
        if (best) {
            LB.Assets.playEffect("sound/click_1.ogg");
            this._onLevelClicked(best);
        }
    },

    _initLevelNodes: function () {
        var levels = LB.Data.levels;
        this._levelNodes = {};
        for (var i = 0; i < levels.length; i++) {
            var lv = levels[i];
            var node = LB.find(this._mapLayer, "map" + ("00" + lv.id).slice(-5));
            if (!node) continue;
            node.setTouchEnabled(false);
            this._levelNodes[lv.id] = node;
            this._refreshLevelNode(lv);
        }
    },

    _refreshLevelNode: function (lv) {
        var node = this._levelNodes[lv.id];
        if (!node) return;
        var hardCleared = LB.Store.hardCleared(lv.id);
        var cleared = LB.Store.normalCleared(lv.id);
        var unlocked = LB.Store.isUnlocked(lv.id, false);
        var tex = "gui/uiwork/levelbase.png";
        if (hardCleared) tex = "gui/uiwork/flag_hard.png";
        else if (cleared) tex = "gui/uiwork/flag_pass.png";
        else if (unlocked) tex = "gui/uiwork/flag_cur.png";
        else tex = "gui/uiwork/levelbase.png";
        LB.loadImageTexture(node, tex);
        if (tex.indexOf("flag") >= 0) {
            node.setSize(cc.size(40, 58));
        } else {
            node.setSize(cc.size(28, 15));
        }
        node.setColor(cc.c3b(255, 255, 255));
        node.setVisible(true);
    },

    _initButtons: function () {
        var that = this;
        var ui = this.ui;
        LB.onTap(ui, "sound_open", function () {
            LB.Store.setSetting("sound", !LB.Store.getSetting("sound"));
            that._updateSoundIcons();
            LB.Assets.playEffect("sound/click_1.ogg");
        });
        LB.onTap(ui, "music_open", function () {
            var on = !LB.Store.getSetting("music");
            LB.Store.setSetting("music", on);
            that._updateSoundIcons();
            if (on) LB.Assets.playMusic("sound/stageui.ogg", true);
            else LB.Assets.stopMusic();
        });
        var teaser = {
            "hero": ["英雄", "英雄养成、技能升级与碎片收集为联网/内购模块，此离线 H5 移植版暂未开放。\n英雄仍然会在战场上按原版规则协助作战。"],
            "shopping": ["商店", "商店与宝石充值属于原版联网内购模块，此离线 H5 移植版未包含。"],
            "build_enhance": ["角色强化", "建筑 / 士兵强化属于养成存档模块，此离线 H5 移植版暂未开放。\n关卡内的建筑等级、据点属性与兵种克制均按原版数据运行。"],
            "helps": ["成就", "联网成就与全球排行暂未开放。\n关卡通关记录与星级会保存在浏览器本地。"],
            "email": ["欢乐转盘", "幸运转盘为联网抽奖模块，此离线版未包含。"],
            "btnStudio": ["关于移植版", "原版：小小战役（刀塔塔防）v2.x，Cocos2d-x 2.x 原生安卓版。\n本移植版使用同一引擎体系的官方 HTML5 分支 Cocos2d-html5 v2.2.3，\n复用 APK 内的全部美术、音效、关卡 XML 与 CocoStudio UI。"],
            "btnChanger": ["修改名称", "离线移植版固定使用默认指挥官名称。"]
        };
        for (var key in teaser) {
            (function (k) {
                var node = LB.find(ui, k);
                if (node) {
                    LB.onTap(ui, k, function () {
                        LB.Assets.playEffect("sound/click_1.ogg");
                        LB.Alert.show(that, teaser[k][0], teaser[k][1]);
                    });
                }
            })(key);
        }
    },

    _onLevelClicked: function (levelId) {
        if (!LB.Store.isUnlocked(levelId, false)) {
            LB.Toast.show(this, "尚未解锁：请先通过上一场战役");
            return;
        }
        this._openToBattle(levelId);
    },

    _openToBattle: function (levelId) {
        if (this._toBattle) { this._toBattle.destroy(); this._toBattle = null; }
        this._toBattle = new LB.ToBattlePanel(this, levelId, function (id, hard) {
            LB.Assets.playEffect("sound/tobattle_btn.ogg");
            var scene = LB.BattleScene.create(id, hard);
            cc.Director.getInstance().replaceScene(cc.TransitionFade.create(0.3, scene));
        });
        this._toBattle.show();
    },

    refresh: function () {
        LB.setLabel(this.ui, "starsum", LB.Store.totalStars() + "/90");
        var levels = LB.Data.levels;
        for (var i = 0; i < levels.length; i++) this._refreshLevelNode(levels[i]);
    }
});
LB.StageScene.create = function () { return new LB.StageScene(); };

/**
 * Pre-battle briefing panel (tobattle.json).
 */
LB.ToBattlePanel = function (scene, levelId, onStart) {
    this.scene = scene;
    this.levelId = levelId;
    this.onStart = onStart;
    this.hard = false;
    this.root = null;
    this._build();
};
LB.ToBattlePanel.prototype = {
    _build: function () {
        var scene = this.scene;
        var size = cc.Director.getInstance().getWinSize();
        var lv = LB.Data.levelById[this.levelId];
        var mapN = LB.Data.loadMap(this.levelId, false);

        var root = cc.Node.create();
        var dim = LB.makeBlocker(null, null, -150);
        dim.setColor(cc.c3b(0, 0, 0));
        dim.setOpacity(170);
        root.addChild(dim, 0);

        var panel = LB.loadUI("gui/uiwork/tobattle.json");
        if (panel) panel.setTouchPriority(-200);
        root.addChild(panel, 1);
        this.root = root;
        this.panel = panel;
        scene._modalRoot.addChild(root);
        dim.runAction(cc.FadeIn.create(0.15));

        // texts
        LB.setLabel(panel, "level_name", lv.name);
        LB.setLabel(panel, "level_desc", lv.content);
        LB.setLabel(panel, "lab_mode", LB.Data.t("ToBattle_lab_mode"));
        LB.setLabel(panel, "lab_mode0", LB.Data.t("ToBattle_lab_mode0"));
        LB.setLabel(panel, "lab_mode1", LB.Data.t("ToBattle_lab_mode1"));
        LB.setLabel(panel, "Tobattle", LB.Data.t("to_battle_tobattlepic"));
        LB.setLabel(panel, "record", LB.Data.t("to_battle_Notconquered"));
        LB.setLabel(panel, "bestTime", LB.fmtTime(mapN.bestTime));

        // micromap
        var mm = LB.find(panel, "micromap");
        if (mm) LB.loadImageTexture(mm, lv.micromap);

        // hide hero potion booster & online stats details
        LB.setVisible(panel, "boxHero", false);
        LB.setVisible(panel, "labHero", false);
        ["labWarr","labArcher","labGiant","labBarrack","labFarm","labTower"].forEach(function(n){ LB.setLabel(panel, n, "1"); });
        // level limit label
        var limitLab = LB.find(panel, "lablimit");
        if (limitLab) {
            if (mapN.limit > 0) limitLab.setVisible(true), limitLab.setText(LB.Data.t("ToBattle_lablimit", mapN.limit));
            else limitLab.setVisible(false);
        }

        var that = this;
        var boxEasy = LB.find(panel, "box_mode0");
        var boxHard = LB.find(panel, "box_mode1");
        if (boxEasy) {
            boxEasy.setTouchEnabled(true);
            boxEasy.addTouchEventListener(function (s, t) {
                if (t === ccs.TouchEventType.ended) { that._setMode(false); LB.Assets.playEffect("sound/change_soldier_click.ogg"); }
            }, window);
        }
        if (boxHard) {
            boxHard.setTouchEnabled(true);
            boxHard.addTouchEventListener(function (s, t) {
                if (t === ccs.TouchEventType.ended) {
                    if (!LB.Store.isUnlocked(that.levelId, true)) {
                        LB.Toast.show(scene, "困难模式：先通关普通模式后解锁");
                        return;
                    }
                    that._setMode(true);
                    LB.Assets.playEffect("sound/change_soldier_click.ogg");
                }
            }, window);
        }
        LB.onTap(panel, "Tobattle", function () {
            var cb = that.onStart;
            var id = that.levelId, hard = that.hard;
            that.destroy();
            cb(id, hard);
        });
        LB.onTap(panel, "cancel", function () { that.destroy(); });

        this._setMode(false);
        LB.popIn(panel, 0.14);
    },

    _setMode: function (hard) {
        this.hard = hard;
        var panel = this.panel;
        var lvData = LB.Store.getLevel(this.levelId);
        var rec = hard ? lvData.h : lvData.n;
        var stars = rec.stars || 0;
        for (var i = 1; i <= 3; i++) {
            var st = LB.find(panel, "star" + i);
            if (st) {
                LB.loadImageTexture(st, stars >= i ? "gui/uiwork/victoryUI/victory_3.png" : "gui/uiwork/victoryUI/victory_4.png");
                st.setVisible(stars >= i);
            }
        }
        var recLab = LB.find(panel, "record");
        if (recLab) {
            if (rec.time > 0) recLab.setText(LB.fmtTime(rec.time) + "  本地最佳");
            else recLab.setText(LB.Data.t("to_battle_Notconquered"));
        }
        var map = LB.Data.loadMap(this.levelId, hard);
        LB.setLabel(panel, "bestTime", LB.fmtTime(map.bestTime));
        var crown = LB.find(panel, "hardcrown");
        if (crown) crown.setVisible(hard);
        var lock = LB.find(panel, "imgLock");
        if (lock) lock.setVisible(!LB.Store.isUnlocked(this.levelId, true));
        var be = LB.find(panel, "box_mode0"), bh = LB.find(panel, "box_mode1");
        if (be) be.setSelectedState(!hard);
        if (bh) bh.setSelectedState(hard && LB.Store.isUnlocked(this.levelId, true));
    },

    show: function () {},
    destroy: function () {
        if (this.root) {
            this.root.removeFromParent(true);
            this.root = null;
        }
    }
};
