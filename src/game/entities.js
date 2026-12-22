/**
 * Battle simulation core - ported game rules from libgame.so (uGameScene / uSceneBuilding /
 * uSceneBarrack / uSceneMine / uSceneArrowTower / uSceneWarrior / uRobot).
 * Pure logic + simple hook interface consumed by the cocos2d-html5 scene.
 */
LB.Tables = {
    hpMul:  [1.00, 1.05, 1.10, 1.15, 1.20, 1.25, 1.31, 1.37, 1.43, 1.49, 1.55, 1.62, 1.69, 1.76, 1.83, 1.90],
    atkMul: [1.00, 1.04, 1.08, 1.12, 1.16, 1.20, 1.26, 1.32, 1.38, 1.44, 1.50, 1.59, 1.68, 1.77, 1.86, 1.95],
    spdMul: [1.00, 1.04, 1.08, 1.12, 1.16, 1.20, 1.25, 1.30, 1.35, 1.40, 1.45, 1.51, 1.57, 1.63, 1.69, 1.75],
    trainMs: [4500, 4186, 4072, 3965, 3863, 3766, 3629, 3502, 3383, 3273, 3169, 3041, 2922, 2813, 2711, 2616],
    speedFactor: 40,
    DROP_CAP: 150
};

LB.KIND = {
    WARRIOR: 1, ARCHER: 2, DUZI: 3, SKULL: 4,
    PALADIN: 6, DEATHHUNTER: 7, TITAN: 8, TVASTAR: 9, DRAGON: 10, WIZARD: 11
};

LB.KIND_INFO = {
    1:  { key: "warrior", sheet: "warrior", cfg: "warrior" },
    2:  { key: "archer",  sheet: "archer",  cfg: "archer" },
    3:  { key: "duzi",    sheet: "duzi",    cfg: "duzi" },
    4:  { key: "skull",   sheet: "skull",   cfg: "skull" },
    6:  { key: "paladin",     sheet: "paladin",     cfg: "paladin",     hero: true },
    7:  { key: "deathhunter", sheet: "deathhunter", cfg: "deathhunter", hero: true },
    8:  { key: "titan",       sheet: "titan",       cfg: "titan",       hero: true },
    9:  { key: "tvastar",     sheet: "tvastar",     cfg: "tvastar",     hero: true },
    10: { key: "dragon",      sheet: "dragon",      cfg: "dragon",      hero: true },
    11: { key: "wizard",      sheet: "wizard",      cfg: "wizard",      hero: true }
};

LB.TYPE = {
    SPACE: 1, MINE: 2, TOWER: 3, BARRACK: 4, CASTLE: 5, BLOCK: 6, GATEWAY: 7, SQUARE: 8,
    NAMES: { 1: "space", 2: "mine", 3: "arrowtower", 4: "barrack", 5: "castle", 6: "block", 7: "gateway", 8: "square" }
};

/** Core simulation --------------------------------------------------------- */
LB.Core = function (map, view, opts) {
    this.map = map;
    this.view = view || {};
    this.opts = opts || {};
    this.time = 0;            // elapsed game seconds
    this.timeLeft = map.time;
    this.paused = false;
    this.over = false;
    this.result = 0;          // 1 win, 2 lose
    this.buildings = [];
    this.byId = {};
    this.robots = {};
    this.units = [];
    this._unitSeq = 1;
    this._aiTimer = 0;
    this.selected = null;
    this.skillMode = null;    // 'light' | 'resurge' | 'speedup'
    this.kills = 0;
    this.stonesUsed = 0;
    LB._curCore = this;
    this._init();
};

LB.Core.prototype = {
    _init: function () {
        var map = this.map, i, k;
        // 1) robots from MasterEditor
        for (i = 0; i < map.masters.length; i++) {
            var m = map.masters[i];
            this._addRobot(m.id, {
                group: m.group, color: m.color, cheat: m.cheat,
                armySize: m.size + Math.floor(Math.random() * (m.sizeRand + 1))
            });
        }
        // 2) make sure every castle master has a robot definition
        for (i = 0; i < map.entries.length; i++) {
            var e = map.entries[i];
            if (e.type === LB.TYPE.CASTLE && this.robots[e.master] === undefined) {
                this._addRobot(e.master, { group: e.master, color: e.master % 4, cheat: 1.0, armySize: 10 });
            }
        }
        // 3) buildings
        for (i = 0; i < map.entries.length; i++) {
            var b = this._createBuilding(map.entries[i]);
            this.buildings.push(b);
            this.byId[b.id] = b;
        }
        // 4) initial troops and heroes (created after all buildings exist)
        for (i = 0; i < this.buildings.length; i++) {
            this._spawnInitialTroops(this.buildings[i]);
        }
        // player robot defaults
        var me = this.robots[0];
        if (me) {
            me.food = map.food;
            me.stones = 100;
        }
        // give AI a small starting food reserve
        for (k in this.robots) {
            var r = this.robots[k];
            if (r.id !== 0) r.food = Math.max(r.food || 0, 40 + map.food);
        }
    },

    _addRobot: function (id, d) {
        var def = {
            id: id, group: d.group, color: d.color, cheat: d.cheat,
            armySize: d.armySize, food: 0, stones: 0,
            upLv: { warrior: 0, archer: 0, duzi: 0, farm: 0, tower: 0, barrack: 0 }
        };
        if (id === 0) {
            var up = (LB.Store && LB.Store.load().upgrades) || {};
            def.upLv.warrior = up.warrior !== undefined ? up.warrior : 5;
            def.upLv.archer = up.archer !== undefined ? up.archer : 5;
            def.upLv.duzi = up.duzi !== undefined ? up.duzi : 5;
            def.upLv.farm = up.farm !== undefined ? up.farm : 5;
            def.upLv.tower = up.tower !== undefined ? up.tower : 5;
            def.upLv.barrack = up.barrack !== undefined ? up.barrack : 5;
            def.isPlayer = true;
        }
        this.robots[id] = def;
    },

    _createBuilding: function (e) {
        var type = e.type;
        var b = {
            id: e.id, entry: e, type: type, baseType: type,
            master: e.master, level: e.level,
            x: e.x, y: e.y,
            energy: e.energy, strength: e.strength, vigor: e.vigor,
            occupyNeed: e.occupy || 10,
            soldierMax: e.soldierMax || 200,
            armySize: e.armySize,
            variety: e.variable || 0,
            hp: e.curhp || e.maxhp || 1000,
            maxHp: e.maxhp || e.curhp || 1000,
            destroyed: false, originalHp: e.maxhp || e.curhp || 1000,
            troops: [],           // garrisoned units (incl. occupying units)
            produceType: 1,
            produceTimer: 0,
            towerTimer: 600,
            mineTimer: 0,
            rallyUid: -1,
            paths: e.paths || [],
            heroesData: e.heroes || [],
            selected: false
        };
        if (b.master === 0) {
            var r0 = this.robots[0];
            if (type === 2) b.level = r0.upLv.farm;
            else if (type === 3) b.level = r0.upLv.tower;
            else if (type === 4) b.level = r0.upLv.barrack;
        }
        if (b.hp <= 0) b.hp = 1;
        return b;
    },

    robot: function (id) { return this.robots[id]; },
    isPlayerBuilding: function (b) { return b && b.master === 0; },

    sameTeam: function (masterA, masterB) {
        if (masterA === 999 || masterB === 999) return masterA === masterB;
        var ra = this.robots[masterA], rb = this.robots[masterB];
        if (!ra || !rb) return masterA === masterB;
        return ra.group === rb.group;
    },
    isEnemyToBuilding: function (master, b) {
        if (!b) return false;
        if (master === 999) return b.master !== 999;
        return !this.sameTeam(master, b.master);
    },

    // ---------------------------------------------------------------- troops
    _unitStats: function (kind, robot, b) {
        var info = LB.KIND_INFO[kind];
        var cfg = LB.Data.config.soldiers[info.cfg] || {};
        var T = LB.Tables;
        var isPlayer = robot && robot.id === 0;
        var cheat = robot ? robot.cheat : 1;
        var lv = 0, tier = 0;
        var hp, atk, spd, interval, range, view, scale = 0.43;
        if (kind === 1 || kind === 2 || kind === 3) {
            var key = info.key;
            lv = isPlayer ? (robot.upLv[key] || 0) : 0;
            var i0 = Math.max(0, Math.min(15, lv));
            if (isPlayer) {
                if (kind === 1) {
                    hp = (b.energy / 7 + 20) * T.hpMul[i0];
                    atk = (b.strength / 12 + 4) * T.atkMul[i0];
                    spd = T.speedFactor * (b.vigor / 100 + 1.1) * T.spdMul[i0];
                } else if (kind === 2) {
                    hp = (b.energy / 6 + 24) * T.hpMul[i0];
                    atk = (b.strength / 7 + 7) * T.atkMul[i0];
                    spd = T.speedFactor * (b.vigor / 150 + 1) * T.spdMul[i0];
                } else {
                    hp = (b.energy / 3 + 32) * T.hpMul[i0];
                    atk = (b.strength / 10 + 5) * T.atkMul[i0];
                    spd = T.speedFactor * (b.vigor / 200 + 0.8) * T.spdMul[i0];
                }
            } else {
                if (kind === 1) {
                    hp = (b.energy / 7 + 20) * cheat;
                    atk = (b.strength / 12 + 4) * cheat;
                    spd = T.speedFactor * (b.vigor / 100 + 1.1) * cheat;
                } else if (kind === 2) {
                    hp = (b.energy / 6 + 24) * cheat;
                    atk = (b.strength / 7 + 7) * cheat;
                    spd = T.speedFactor * (b.vigor / 150 + 1) * cheat;
                } else {
                    hp = (b.energy / 3 + 32) * cheat;
                    atk = (b.strength / 10 + 5) * cheat;
                    spd = T.speedFactor * (b.vigor / 200 + 0.8) * cheat;
                }
            }
            if (isPlayer) tier = Math.min(3, Math.floor(lv / 5));
            else tier = Math.max(0, Math.min(3, Math.max(Math.floor((cheat - 1) / 4), Math.floor(b.level / 5))));
            interval = cfg.attack_Interval || 1000;
            range = cfg.attack_radius || 30;
            view = cfg.view_radius || 70;
            if (kind === 3) scale = 0.45;
        } else if (kind === 4) { // skull
            hp = 110 * cheat;
            atk = 16 * cheat;
            spd = 62;
            tier = 0;
            interval = 1000; range = 30; view = 70; scale = 0.43;
        } else {
            // heroes
            var hl = 1;
            for (var hi = 0; hi < b.heroesData.length; hi++) {
                if (b.heroesData[hi].type > 0 && (b.heroesData[hi].type + 5) === kind) { hl = b.heroesData[hi].level || 1; break; }
            }
            hp = (240 + hl * 55) * cheat;
            atk = (20 + hl * 5) * cheat;
            spd = 48;
            tier = Math.min(3, Math.floor(hl / 5));
            interval = cfg.attack_Interval || 1000;
            range = cfg.attack_radius || 40;
            view = cfg.view_radius || 150;
            scale = kind === LB.KIND.DRAGON ? 0.52 : 0.5;
        }
        hp = Math.max(8, Math.round(hp));
        atk = Math.max(3, Math.round(atk));
        spd = Math.max(12, Math.round(spd + (Math.random() * 9 - 4)));
        var unit = {
            id: this._unitSeq++, kind: kind, info: info, teamId: b.master, robot: robot,
            x: b.x, y: b.y, homeId: b.id,
            hp: hp, maxHp: hp, atk: atk, speed: spd, baseSpeed: spd,
            interval: interval, atkTimer: 0, range: range, view: view,
            state: "garrison", path: null, pathIdx: 0, target: null, targetB: null,
            tier: tier, scale: scale, facing: 1, moving: false,
            speedBuffUntil: 0
        };
        return unit;
    },

    _spawnInitialTroops: function (b) {
        var e = b.entry, robot = this.robot(b.master);
        if (!robot) return;
        var counts = [e.soldierNum[0] || 0, e.soldierNum[1] || 0, e.soldierNum[2] || 0];
        var kinds = [1, 2, 3];
        for (var k = 0; k < 3; k++) {
            for (var i = 0; i < counts[k]; i++) {
                var u = this._unitStats(kinds[k], robot, b);
                var ang = Math.random() * Math.PI * 2, rad = 26 + Math.random() * 26;
                u.x = b.x + Math.cos(ang) * rad;
                u.y = b.y + Math.sin(ang) * rad;
                b.troops.push(u);
            }
        }
        if (e.heroes) {
            for (var h = 0; h < e.heroes.length; h++) {
                var hd = e.heroes[h];
                if (hd && hd.type > 0) {
                    var kind = 5 + hd.type;
                    if (LB.KIND_INFO[kind]) {
                        var hu = this._unitStats(kind, robot, b);
                        hu.isHero = true;
                        hu.ai = hd.ai || 0;
                        hu.heroLevel = hd.level || 1;
                        hu.x = b.x + (h - 1) * 22;
                        hu.y = b.y + 18;
                        b.troops.push(hu);
                    }
                }
            }
        }
        if (b.master !== 0 && b.type === LB.TYPE.BARRACK) {
            b.produceType = 1 + ((b.id + robot.id) % 3);
        }
    },

    troopsCount: function (b, master) {
        var n = 0;
        for (var i = 0; i < b.troops.length; i++) {
            if (master === undefined || b.troops[i].teamId === master) n++;
        }
        return n;
    },

    totalTroopsOf: function (robotId) {
        var n = 0, i, j;
        for (i = 0; i < this.units.length; i++) if (this.units[i].teamId === robotId) n++;
        for (i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            for (j = 0; j < b.troops.length; j++) if (b.troops[j].teamId === robotId) n++;
        }
        return n;
    },

    // ---------------------------------------------------------------- graph
    findPath: function (fromId, toId) {
        if (fromId === toId) return null;
        var dist = {}, prev = {}, visited = {}, i;
        var fromB = this.byId[fromId], toB = this.byId[toId];
        if (!fromB || !toB) return null;
        for (i = 0; i < this.buildings.length; i++) dist[this.buildings[i].id] = Infinity;
        dist[fromId] = 0;
        while (true) {
            var u = -1, best = Infinity;
            for (i = 0; i < this.buildings.length; i++) {
                var id = this.buildings[i].id;
                if (!visited[id] && dist[id] < best) { best = dist[id]; u = id; }
            }
            if (u === -1 || u === toId) break;
            visited[u] = true;
            var uB = this.byId[u];
            for (i = 0; i < uB.paths.length; i++) {
                var v = uB.paths[i].id;
                var vB = this.byId[v];
                if (!vB || visited[v]) continue;
                var w = LB.dist(uB.x, uB.y, vB.x, vB.y);
                var nd = dist[u] + w;
                if (nd < dist[v]) { dist[v] = nd; prev[v] = u; }
            }
        }
        if (dist[toId] === Infinity) return null;
        var path = [], cur = toId;
        while (cur !== fromId && cur !== undefined) { path.unshift(cur); cur = prev[cur]; }
        return path.length ? path : null;
    },

    broadcastChange: function (b) {
        if (b && this.view.refreshBuilding) this.view.refreshBuilding(b);
    },

    // ---------------------------------------------------------------- commands
    setProduceType: function (b, kind) {
        if (!b || b.type !== LB.TYPE.BARRACK || b.master !== 0 || b.destroyed) return false;
        b.produceType = kind;
        b.produceTimer = 0;
        this.broadcastChange(b);
        this.sfx("change_soldier_click");
        return true;
    },

    buildOnSpace: function (b, buildType) {
        if (!b || b.type !== LB.TYPE.SPACE || b.master !== 0 || b.destroyed) return "只能在自己的空地基上建造";
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        if (this.troopsCount(b, 0) < need) return "需要 " + need + " 个己方士兵驻扎才能建造";
        var robot = this.robots[0];
        var level = buildType === LB.TYPE.MINE ? robot.upLv.farm :
                    buildType === LB.TYPE.TOWER ? robot.upLv.tower : robot.upLv.barrack;
        var i0 = Math.max(0, Math.min(15, level));
        var base = Math.max(1200, b.maxHp);
        var mul = buildType === LB.TYPE.TOWER ? 1.9 : 1.12;
        var hp = Math.round(base * mul * (1 + 0.12 * i0));
        var removed = 0;
        for (var i = b.troops.length - 1; i >= 0 && removed < need; i--) {
            if (b.troops[i].teamId === 0) { b.troops.splice(i, 1); removed++; }
        }
        b.type = buildType;
        b.level = level;
        b.maxHp = hp; b.hp = hp; b.destroyed = false; b.produceTimer = 0; b.towerTimer = 500; b.mineTimer = 0;
        b.produceType = 1;
        b.rallyUid = -1;
        this.sfx(buildType === LB.TYPE.MINE ? "famer_build_1" : (buildType === LB.TYPE.TOWER ? "town_build_1" : "barrack_build_1"));
        if (this.view.onBuildEffect) this.view.onBuildEffect(b);
        if (this.view.onFloatText) this.view.onFloatText(b.x, b.y + 46, "-" + need + " 士兵", "army");
        this.broadcastChange(b);
        return null;
    },

    sendTroops: function (b, targetId) {
        if (!b || b.master !== 0 || b.destroyed) return "请选择自己的建筑";
        if (targetId === b.id) return "不能派遣到自己";
        var target = this.byId[targetId];
        if (!target) return "无效的目标";
        var path = this.findPath(b.id, targetId);
        if (!path) return "没有可到达的路线";
        b.rallyUid = targetId;
        var moving = [], rest = [];
        for (var i = 0; i < b.troops.length; i++) {
            if (b.troops[i].teamId === 0) moving.push(b.troops[i]); else rest.push(b.troops[i]);
        }
        if (!moving.length) return "没有可派遣的士兵";
        b.troops = rest;
        for (var j = 0; j < moving.length; j++) {
            var u = moving[j];
            u.state = "move"; u.path = path.slice(); u.pathIdx = 0;
            u.x = b.x + (Math.random() * 20 - 10); u.y = b.y + (Math.random() * 16 - 8);
            u.target = null; u.targetB = null;
            this.units.push(u);
            if (this.view.onUnitDeploy) this.view.onUnitDeploy(u);
        }
        this.sfx("moveto_btn");
        this.broadcastChange(b);
        return null;
    },

    sellBuilding: function (b) {
        if (!b || b.master !== 0 || b.destroyed) return "无法拆除";
        if (b.type !== LB.TYPE.MINE && b.type !== LB.TYPE.TOWER && b.type !== LB.TYPE.BARRACK)
            return "该建筑不能拆除";
        var cfg = LB.Data.config.buildings[LB.TYPE.NAMES[b.type]] || {};
        var refund = Math.round((cfg.sale || 30) * (1 + 0.15 * b.level));
        var robot = this.robots[0];
        robot.food += refund;
        this._clearTroops(b);
        b.type = LB.TYPE.SPACE;
        b.master = 999;
        b.level = 5;
        b.maxHp = 1600; b.hp = 1600; b.destroyed = false;
        b.rallyUid = -1; b.produceTimer = 0;
        this.sfx("pop_destroy");
        if (this.view.onFloatText) this.view.onFloatText(b.x, b.y + 50, "+" + refund, "food");
        if (this.selected === b) { this.selected = null; if (this.view.onSelect) this.view.onSelect(null); }
        this.broadcastChange(b);
        return null;
    },

    rebuildBuilding: function (b) {
        if (!b || !b.destroyed) return "无需重建";
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        if (this.troopsCount(b, 0) < need) return "需要 " + need + " 个己方士兵才能重建";
        this._captureBuilding(b, 0, true);
        return null;
    },

    _clearTroops: function (b) { b.troops = []; },

    _captureBuilding: function (b, master, manual) {
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        var kept = [], i;
        for (i = 0; i < b.troops.length; i++) {
            if (b.troops[i].teamId === master) kept.push(b.troops[i]);
        }
        kept.sort(function (a, c) { return (c.isHero ? 1 : 0) - (a.isHero ? 1 : 0); });
        var consumed = 0, rest = [];
        for (i = 0; i < kept.length; i++) {
            if (consumed < need) consumed++;
            else rest.push(kept[i]);
        }
        for (i = 0; i < b.troops.length; i++) if (b.troops[i].teamId !== master) rest.push(b.troops[i]);
        b.troops = rest;
        var robot = this.robots[master];
        b.master = master;
        b.destroyed = false;
        if (b.type === LB.TYPE.SPACE) {
            b.level = Math.max(b.level, 5);
            b.maxHp = Math.max(1200, Math.round(b.originalHp * 0.75));
        } else {
            var lv = 5;
            if (master === 0 && robot) {
                if (b.type === LB.TYPE.MINE) lv = robot.upLv.farm;
                else if (b.type === LB.TYPE.TOWER) lv = robot.upLv.tower;
                else if (b.type === LB.TYPE.BARRACK) lv = robot.upLv.barrack;
            }
            b.level = Math.max(1, lv);
            var i0 = Math.max(0, Math.min(15, b.level));
            var base = 1600;
            var mul = b.type === LB.TYPE.TOWER ? 1.9 : 1.12;
            b.maxHp = Math.round(base * mul * (1 + 0.12 * i0));
            b.produceType = master === 0 ? 1 : 1 + ((b.id + master) % 3);
            b.produceTimer = 0; b.towerTimer = 500; b.mineTimer = 0;
        }
        b.hp = b.maxHp;
        b.rallyUid = -1;
        if (master !== 0 && robot && b.type === LB.TYPE.SPACE) {
            this._aiBuildOnSpace(b, robot);
        }
        if (this.view.onCaptureEffect) this.view.onCaptureEffect(b);
        this.sfx(b.type === LB.TYPE.BARRACK ? "barrack_rebuild" : "town_rebuild");
        this.broadcastChange(b);
    },

    _aiBuildOnSpace: function (b, robot) {
        var mines = 0, barracks = 0, towers = 0, i;
        for (i = 0; i < this.buildings.length; i++) {
            var o = this.buildings[i];
            if (o.master === robot.id && !o.destroyed) {
                if (o.type === LB.TYPE.MINE) mines++;
                else if (o.type === LB.TYPE.BARRACK) barracks++;
                else if (o.type === LB.TYPE.TOWER) towers++;
            }
        }
        var type;
        if (mines === 0) type = LB.TYPE.MINE;
        else if (barracks * 4 < mines * 3 + 1) type = LB.TYPE.BARRACK;
        else if (towers < Math.ceil((mines + barracks) / 3) && b.vigor >= 60) type = LB.TYPE.TOWER;
        else if (barracks <= mines) type = LB.TYPE.BARRACK;
        else type = LB.TYPE.MINE;
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        var removed = 0;
        for (var k = b.troops.length - 1; k >= 0 && removed < need; k--) {
            if (b.troops[k].teamId === robot.id) { b.troops.splice(k, 1); removed++; }
        }
        b.type = type;
        b.level = 5;
        var hp = Math.round(1600 * (type === LB.TYPE.TOWER ? 1.9 : 1.12) * 1.6);
        b.maxHp = hp; b.hp = hp;
        b.produceType = type === LB.TYPE.BARRACK ? 1 + ((b.id + robot.id) % 3) : 1;
        b.produceTimer = 0; b.towerTimer = 500;
        if (this.view.onBuildEffect) this.view.onBuildEffect(b);
        this.broadcastChange(b);
    },

    // ---------------------------------------------------------------- skills
    castSkill: function (kind, b) {
        if (!b || b.master !== 0) return "请选择自己的建筑";
        var robot = this.robots[0];
        var cost = 20;
        if (robot.stones < cost) return "宝石不足（需要 " + cost + " 宝石）";
        var cx = b.x, cy = b.y, i, u;
        if (kind === "light") {
            robot.stones -= cost;
            b.hp = Math.min(b.maxHp, b.hp + Math.round(b.maxHp * 0.4));
            for (i = 0; i < this.units.length; i++) {
                u = this.units[i];
                if (u.teamId === 0 && LB.dist(u.x, u.y, cx, cy) <= 320) {
                    u.hp = Math.min(u.maxHp, Math.round(u.hp + u.maxHp * 0.5));
                }
            }
            for (i = 0; i < b.troops.length; i++) {
                if (b.troops[i].teamId === 0) b.troops[i].hp = b.troops[i].maxHp;
            }
            this.sfx("skill_heal");
            if (this.view.onSkillEffect) this.view.onSkillEffect("light", cx, cy);
        } else if (kind === "resurge") {
            robot.stones -= cost;
            for (i = 0; i < 10; i++) {
                var su = this._unitStats(LB.KIND.SKULL, robot, b);
                su.x = b.x + (Math.random() * 46 - 23);
                su.y = b.y + (Math.random() * 36 - 18);
                b.troops.push(su);
            }
            this.sfx("call_skull_1");
            if (this.view.onSkillEffect) this.view.onSkillEffect("resurge", cx, cy);
        } else if (kind === "speedup") {
            robot.stones -= cost;
            for (i = 0; i < this.units.length; i++) {
                u = this.units[i];
                if (u.teamId === 0 && LB.dist(u.x, u.y, cx, cy) <= 380) u.speedBuffUntil = this.time + 15;
            }
            for (i = 0; i < b.troops.length; i++) if (b.troops[i].teamId === 0) b.troops[i].speedBuffUntil = this.time + 15;
            this.sfx("skill_speed");
            if (this.view.onSkillEffect) this.view.onSkillEffect("speed", cx, cy);
        } else return "未知技能";
        this.stonesUsed += cost;
        this.broadcastChange(b);
        return null;
    },

    // ---------------------------------------------------------------- combat helpers
    _counterMultiplier: function (attackerKind, defenderKind) {
        var ai = LB.KIND_INFO[attackerKind], di = LB.KIND_INFO[defenderKind];
        if (!ai || !di || !ai.cfg || !di.cfg) return 1;
        var row = LB.Data.config.soldiers[ai.cfg];
        if (!row) return 1;
        var v = row[di.cfg];
        if (typeof v === "number" && isFinite(v) && v >= 10) return v / 100;
        if (v && v.length) return v[0] / 100;
        return 1;
    },

    damageUnit: function (target, dmg, attacker) {
        if (!target || target.hp <= 0 || target.dead) return;
        dmg = Math.max(1, Math.round(dmg));
        target.hp -= dmg;
        if (this.view.onUnitHit) this.view.onUnitHit(target, dmg);
        if (target.hp <= 0) {
            target.hp = 0;
            this._killUnit(target, attacker);
        }
    },

    _killUnit: function (u) {
        if (u.dead) return;
        u.dead = true;
        if (u.teamId !== 0) this.kills++;
        var idx = this.units.indexOf(u);
        if (idx >= 0) this.units.splice(idx, 1);
        for (var i = 0; i < this.buildings.length; i++) {
            var arr = this.buildings[i].troops, j = arr.indexOf(u);
            if (j >= 0) { arr.splice(j, 1); break; }
        }
        this.sfx(u.kind === 1 ? "war_die_1" : (u.kind === 2 ? "archer_die_1" : (u.kind === 3 ? "duzi_die_1" : "skull_die_1")));
        if (this.view.onUnitRemoved) this.view.onUnitRemoved(u);
    },

    damageBuilding: function (b, dmg, attackerMaster) {
        if (!b || b.destroyed || b.hp <= 0) return;
        if (!this.isEnemyToBuilding(attackerMaster, b)) return;
        dmg = Math.max(1, Math.round(dmg));
        b.hp -= dmg;
        b.lastHitTime = this.time;
        if (b.hp <= 0) {
            b.hp = 0; b.destroyed = true;
            this.sfx(b.type === LB.TYPE.TOWER ? "town_destroy_1" : (b.type === LB.TYPE.BARRACK ? "barrack_destroy_0" : (b.type === LB.TYPE.CASTLE ? "castle_2" : "famer_destroy")));
            if (this.view.onBuildingDestroyed) this.view.onBuildingDestroyed(b);
            this.broadcastChange(b);
            this._checkGameOver();
        } else if (this.view.onBuildingHit) {
            this.view.onBuildingHit(b);
        }
    },

    selectBuilding: function (b) {
        if (this.selected === b) return;
        if (this.selected) this.selected.selected = false;
        this.selected = b;
        if (b) b.selected = true;
        if (this.view.onSelect) this.view.onSelect(b);
    },

    // ---------------------------------------------------------------- update loop
    update: function (dt) {
        if (this.paused || this.over) return;
        dt = Math.min(dt, 0.1);
        this.time += dt;
        this.timeLeft -= dt;
        if (this.timeLeft <= 0) {
            this.timeLeft = 0;
            this._checkGameOver(true);
            return;
        }
        var i;
        for (i = 0; i < this.buildings.length; i++) this._updateBuilding(this.buildings[i], dt);
        for (i = this.units.length - 1; i >= 0; i--) {
            var u = this.units[i];
            if (u && !u.dead) this._updateUnit(u, dt);
        }
        this._aiTimer += dt;
        if (this._aiTimer >= 4.5) {
            this._aiTimer = 0;
            this._runAI();
        }
        if (this.view.updateHud) this.view.updateHud();
        this._checkGameOver();
    },

    _updateBuilding: function (b, dt) {
        if (b.destroyed) return;
        var robot = this.robots[b.master];
        if (!robot) return;
        if (b.type === LB.TYPE.MINE) {
            b.mineTimer += dt * 1000;
            if (b.mineTimer >= 5000) {
                b.mineTimer -= 5000;
                var prod = Math.round(8 + b.vigor * 0.12 + b.level * 0.6);
                robot.food += prod;
                if (b.master === 0 && this.view.onFloatText) this.view.onFloatText(b.x, b.y + 46, "+" + prod, "food");
            }
        }
        if (b.type === LB.TYPE.BARRACK && b.produceType) {
            var kind = b.produceType;
            var cfg = LB.Data.config.soldiers[LB.KIND_INFO[kind].cfg] || {};
            var cost = cfg.soldier_consume_gold || 6;
            var lv = Math.max(0, Math.min(15, b.level | 0));
            var interval = LB.Tables.trainMs[lv] || 3800;
            if (b.produceTimer < interval) b.produceTimer += dt * 1000;
            if (b.produceTimer >= interval) {
                var cap = Math.min(b.soldierMax || 200, LB.Tables.DROP_CAP);
                if (robot.food >= cost && b.troops.length < cap && this.totalTroopsOf(robot.id) < LB.Tables.DROP_CAP) {
                    robot.food -= cost;
                    var u = this._unitStats(kind, robot, b);
                    if (b.rallyUid >= 0 && this.byId[b.rallyUid] && b.rallyUid !== b.id) {
                        var path = this.findPath(b.id, b.rallyUid);
                        if (path) {
                            u.state = "move"; u.path = path; u.pathIdx = 0;
                            u.x = b.x; u.y = b.y;
                            this.units.push(u);
                            if (this.view.onUnitDeploy) this.view.onUnitDeploy(u);
                        } else b.troops.push(u);
                    } else {
                        u.x = b.x + (Math.random() * 30 - 15); u.y = b.y + (Math.random() * 20 - 10);
                        b.troops.push(u);
                    }
                    b.produceTimer = 0;
                    if (b.master === 0) {
                        this.sfx(kind === 1 ? "town_create_0" : (kind === 2 ? "fram_create_0" : "barrack_create_0"));
                        if (this.view.onFloatText) this.view.onFloatText(b.x, b.y + 42, "-" + cost, "food");
                    }
                    this.broadcastChange(b);
                } else {
                    b.produceTimer = interval;
                }
            }
        }
        if (b.type === LB.TYPE.TOWER) {
            var baseInterval = 1400;
            var intervalT = Math.max(550, baseInterval * 100 / (100 + b.level * 12));
            b.towerTimer += dt * 1000;
            if (b.towerTimer >= intervalT) {
                var target = this._findTowerTarget(b);
                if (target) {
                    b.towerTimer = 0;
                    var dmg = Math.round((b.strength * 0.2 + 8) * (1 + 0.08 * b.level));
                    if (this.view.onTowerShoot) this.view.onTowerShoot(b, target);
                    this.damageUnit(target, dmg, { teamId: b.master, kind: b.level >= 15 ? 10 : (b.level >= 10 ? 3 : 2) });
                } else if (b.towerTimer > intervalT * 2) {
                    b.towerTimer = intervalT;
                }
            }
        }
    },

    _findTowerTarget: function (b) {
        var best = null, bestD = 1e9;
        var radius = b.level >= 15 ? 280 : (b.level >= 10 ? 230 : 168);
        for (var i = 0; i < this.units.length; i++) {
            var u = this.units[i];
            if (u.dead) continue;
            if (this.isEnemyToBuilding(b.master, { master: u.teamId })) {
                var d = LB.dist(b.x, b.y, u.x, u.y);
                if (d <= radius && d < bestD) { bestD = d; best = u; }
            }
        }
        return best;
    },

    _findEnemyUnitFor: function (u, radius) {
        var best = null, bestD = radius * radius;
        for (var i = 0; i < this.units.length; i++) {
            var o = this.units[i];
            if (o === u || o.dead) continue;
            if (!this.isEnemyToBuilding(u.teamId, { master: o.teamId })) continue;
            var dx = o.x - u.x, dy = o.y - u.y, d2 = dx * dx + dy * dy;
            if (d2 < bestD) { bestD = d2; best = o; }
        }
        return best;
    },

    _updateUnit: function (u, dt) {
        u.moving = false;
        var spd = u.speed;
        if (u.speedBuffUntil && u.speedBuffUntil > this.time) spd = Math.round(u.speed * 1.6);
        if (u.atkTimer > 0) u.atkTimer -= dt * 1000;

        if (u.state === "move" || u.state === "attackBuilding") {
            if (!u.path || u.pathIdx >= u.path.length) { u.state = "idle"; return; }
            var b = this.byId[u.path[u.pathIdx]];
            if (!b) { u.state = "idle"; return; }
            var blocked = false;
            if (b.type === LB.TYPE.BLOCK) blocked = !b.destroyed;
            else if (this.isEnemyToBuilding(u.teamId, b) && !b.destroyed && b.type !== LB.TYPE.SQUARE) blocked = true;
            var dx = b.x - u.x, dy = b.y - u.y;
            var d = Math.sqrt(dx * dx + dy * dy) || 1;
            if (blocked) {
                var stopDist = 42 + u.range;
                if (d > stopDist) {
                    var en = this._findEnemyUnitFor(u, u.view + 16);
                    if (en) { this._fightUnit(u, en, dt, spd); return; }
                    this._moveToward(u, b.x, b.y, spd, dt);
                    u.state = "move";
                } else {
                    u.state = "attackBuilding";
                    u.targetB = b;
                    if (u.atkTimer <= 0) {
                        u.atkTimer = u.interval;
                        if (this.view.onUnitAttack) this.view.onUnitAttack(u, b, "building");
                        this.damageBuilding(b, u.atk * (u.kind === 3 ? 1.15 : 1), u.teamId);
                    }
                }
                return;
            }
            var en2 = this._findEnemyUnitFor(u, u.view + 12);
            if (en2 && !(b.type === LB.TYPE.SQUARE && this.sameTeam(u.teamId, b.master))) {
                this._fightUnit(u, en2, dt, spd);
                return;
            }
            if (d > 13) {
                u.target = null;
                this._moveToward(u, b.x, b.y, spd, dt);
                return;
            }
            this._onArriveNode(u, b);
        } else if (u.state === "fightUnit") {
            var t = u.target;
            if (!t || t.dead) { u.target = null; u.state = u.path ? "move" : "idle"; return; }
            var dd = LB.dist(u.x, u.y, t.x, t.y);
            if (dd > u.view + 60) { u.target = null; u.state = u.path ? "move" : "idle"; return; }
            var ranged = (u.kind === 2 || u.kind === 4 || (u.kind >= 6 && u.range >= 60));
            if (dd > u.range + 4 && !ranged) this._moveToward(u, t.x, t.y, spd, dt);
            if (dd <= u.range + 10 && u.atkTimer <= 0) {
                u.atkTimer = u.interval;
                var mult = this._counterMultiplier(u.kind, t.kind);
                if (this.view.onUnitAttack) this.view.onUnitAttack(u, t, "unit");
                this.damageUnit(t, u.atk * mult, u);
            }
        } else if (u.state === "idle") {
            if (u.path && u.pathIdx < u.path.length) u.state = "move";
        }
    },

    _fightUnit: function (u, enemy, dt, spd) {
        u.state = "fightUnit";
        u.target = enemy;
        var dd = LB.dist(u.x, u.y, enemy.x, enemy.y);
        var ranged = (u.kind === 2 || u.kind === 4 || (u.kind >= 6 && u.range >= 60));
        if (dd > u.range + 4 && !ranged) this._moveToward(u, enemy.x, enemy.y, spd, dt);
        if (dd <= u.range + 10 && u.atkTimer <= 0) {
            u.atkTimer = u.interval;
            var mult = this._counterMultiplier(u.kind, enemy.kind);
            if (this.view.onUnitAttack) this.view.onUnitAttack(u, enemy, "unit");
            this.damageUnit(enemy, u.atk * mult, u);
        }
    },

    _moveToward: function (u, tx, ty, spd, dt) {
        var dx = tx - u.x, dy = ty - u.y;
        var d = Math.sqrt(dx * dx + dy * dy);
        if (d < 0.001) return;
        var step = Math.min(d, spd * dt);
        u.x += dx / d * step;
        u.y += dy / d * step;
        if (Math.abs(dx) > 1) u.facing = dx >= 0 ? 1 : -1;
        u.moving = true;
    },

    _onArriveNode: function (u, b) {
        var idx = u.pathIdx;
        var isLast = (idx === u.path.length - 1);
        if (b.type === LB.TYPE.GATEWAY) {
            var og = this._pairedGateway(b);
            if (og) {
                if (this.view.onGatewayJump) this.view.onGatewayJump(u, b, og);
                u.x = og.x; u.y = og.y + 6;
            }
        }
        if (!isLast) {
            u.pathIdx++;
            if (u.targetB) u.targetB = null;
            u.state = "move";
            return;
        }
        if (b.type === LB.TYPE.SQUARE) {
            this._garrison(u, b);
            return;
        }
        if (!b.destroyed && b.master !== 999 && this.sameTeam(u.teamId, b.master)) {
            this._garrison(u, b);
            return;
        }
        // neutral / destroyed -> occupy
        var idxIn = this.units.indexOf(u);
        if (idxIn >= 0) this.units.splice(idxIn, 1);
        if (this.view.onUnitGarrisoned) this.view.onUnitGarrisoned(u, b);
        u.state = "garrison"; u.path = null; u.target = null; u.targetB = null;
        b.troops.push(u);
        this._tryCapture(b, u.teamId);
        this.broadcastChange(b);
    },

    _garrison: function (u, b) {
        var idx = this.units.indexOf(u);
        if (idx >= 0) this.units.splice(idx, 1);
        if (this.view.onUnitGarrisoned) this.view.onUnitGarrisoned(u, b);
        u.state = "garrison"; u.path = null; u.target = null; u.targetB = null;
        var ang = Math.random() * Math.PI * 2, rad = 24 + Math.random() * 26;
        u.x = b.x + Math.cos(ang) * rad; u.y = b.y + Math.sin(ang) * rad;
        b.troops.push(u);
        this.broadcastChange(b);
    },

    _tryCapture: function (b, master) {
        var need = LB.Data.config.buildings.space.need_soldier || 10;
        var robot = this.robots[master];
        if (!robot) return;
        // skip if an enemy garrison present (keep simple: only when no enemy soldiers inside)
        for (var j = 0; j < b.troops.length; j++) {
            var t = b.troops[j].teamId;
            if (t !== master && !this.sameTeam(t, master)) return;
        }
        var canTake = (b.type === LB.TYPE.SPACE) || b.destroyed || b.master === 999;
        if (!canTake) return;
        if (this.troopsCount(b, master) >= need) {
            this._captureBuilding(b, master, false);
            if (master === 0 && this.view.toast) this.view.toast("已占领并重建据点！");
        }
    },

    _pairedGateway: function (gw) {
        var v = gw.variety, best = null, i;
        for (i = 0; i < this.buildings.length; i++) {
            var o = this.buildings[i];
            if (o.id === gw.id) continue;
            if (o.variety === v && (o.type === LB.TYPE.SQUARE || o.type === LB.TYPE.GATEWAY)) best = o;
        }
        if (!best) {
            for (var j = 0; j < this.buildings.length; j++) {
                var g = this.buildings[j];
                if (g.type === LB.TYPE.GATEWAY && g.id !== gw.id) { best = g; break; }
            }
        }
        return best;
    },

    // ---------------------------------------------------------------- AI
    _runAI: function () {
        for (var id in this.robots) {
            var r = this.robots[id];
            if (r.id === 0) continue;
            this._aiRobot(r);
        }
    },

    _aiRobot: function (r) {
        var own = [], i;
        for (i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            if (b.master === r.id && !b.destroyed) own.push(b);
        }
        if (!own.length) return;
        var sources = [];
        for (i = 0; i < own.length; i++) {
            var s = own[i];
            if ((s.type === LB.TYPE.BARRACK || s.type === LB.TYPE.CASTLE) && this.troopsCount(s, r.id) > (s.type === LB.TYPE.CASTLE ? 5 : 0)) sources.push(s);
        }
        if (!sources.length) return;
        sources.sort(function (a, c) { return a.troops.length - c.troops.length; });
        var src = sources[0];
        var best = null, bestScore = 1e9;
        for (i = 0; i < this.buildings.length; i++) {
            var t = this.buildings[i];
            if (t.id === src.id) continue;
            if (t.master === r.id && !t.destroyed) continue;
            if (t.type === LB.TYPE.SQUARE) continue;
            var enemy = this.isEnemyToBuilding(r.id, t);
            var neutralSpace = (t.type === LB.TYPE.SPACE && t.master === 999 && !t.destroyed);
            var destroyed = t.destroyed || t.master === 999;
            if (!enemy && !neutralSpace && !destroyed) continue;
            if (t.type === LB.TYPE.BLOCK && t.destroyed) continue;
            var path = this.findPath(src.id, t.id);
            if (!path) continue;
            var pathLen = 0, px = src.x, py = src.y;
            for (var k = 0; k < path.length; k++) {
                var nb = this.byId[path[k]];
                pathLen += LB.dist(px, py, nb.x, nb.y); px = nb.x; py = nb.y;
            }
            var score = pathLen;
            if (t.hp > 0 && t.master !== 999) score += t.hp * 0.35;
            if (t.type === LB.TYPE.CASTLE) score += 1500;
            if (neutralSpace) score -= 400;
            if (t.destroyed) score -= 500;
            if (t.type === LB.TYPE.BARRACK) score -= 150;
            if (t.type === LB.TYPE.TOWER) score += 200;
            if (score < bestScore) { bestScore = score; best = t; }
        }
        if (!best) return;
        var count = this.troopsCount(src, r.id);
        if (src.type === LB.TYPE.CASTLE && count < 9) return;
        var send = (src.type === LB.TYPE.CASTLE) ? Math.floor(count * 0.6) : count;
        this._sendTroopsAI(src, best, send);
    },

    _sendTroopsAI: function (src, target, maxCount) {
        var path = this.findPath(src.id, target.id);
        if (!path) return;
        var moving = [], rest = [];
        for (var i = 0; i < src.troops.length; i++) {
            var u = src.troops[i];
            if (u.teamId === src.master && moving.length < maxCount) moving.push(u); else rest.push(u);
        }
        if (!moving.length) return;
        src.troops = rest;
        src.rallyUid = target.id;
        for (var j = 0; j < moving.length; j++) {
            var m = moving[j];
            m.state = "move"; m.path = path.slice(); m.pathIdx = 0;
            m.x = src.x + (Math.random() * 20 - 10); m.y = src.y + (Math.random() * 16 - 8);
            m.target = null; m.targetB = null;
            this.units.push(m);
            if (this.view.onUnitDeploy) this.view.onUnitDeploy(m);
        }
    },

    // ---------------------------------------------------------------- win / lose
    _checkGameOver: function (forceTimeUp) {
        if (this.over) return;
        var pg = this.robots[0] ? this.robots[0].group : 0;
        var playerCastlesAlive = 0, enemyCastlesAlive = 0;
        for (var i = 0; i < this.buildings.length; i++) {
            var b = this.buildings[i];
            if (b.type !== LB.TYPE.CASTLE || b.destroyed) continue;
            var r = this.robots[b.master];
            if (!r) continue;
            if (r.group === pg) playerCastlesAlive++; else enemyCastlesAlive++;
        }
        if (enemyCastlesAlive === 0) { this._finish(1); return; }
        if (playerCastlesAlive === 0) { this._finish(2); return; }
        if (forceTimeUp) { this._finish(2); }
    },

    _finish: function (result) {
        if (this.over) return;
        this.over = true;
        this.result = result;
        var stars = 0;
        if (result === 1) {
            var limit = this.map.time, best = this.map.bestTime;
            if (this.time <= best) stars = 3;
            else if (this.time <= best + (limit - best) / 2) stars = 2;
            else stars = 1;
        }
        this.stars = stars;
        if (this.view.onGameOver) this.view.onGameOver(result, stars, this.time);
    },

    sfx: function (name) {
        if (this.view.onSound) this.view.onSound(name);
    }
};
