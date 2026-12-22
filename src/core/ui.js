/**
 * Small shared UI helpers built on cocos2d-html5 primitives (toast, modal alert).
 */
/** Full-screen transparent layer that swallows touches (works with cc.Layer touch API). */
LB.makeBlocker = function (w, h, priority) {
    var size = cc.Director.getInstance().getWinSize();
    var l = cc.LayerColor.create(cc.c4b(0, 0, 0, 0), w || size.width, h || size.height);
    l.setTouchMode(cc.TOUCH_ONE_BY_ONE);
    if (priority !== undefined) l.setTouchPriority(priority);
    l.setTouchEnabled(true);
    l.onTouchBegan = function () { return true; };
    return l;
};

LB.Toast = {
    show: function (scene, text, dur) {
        dur = dur || 1.6;
        var size = cc.Director.getInstance().getWinSize();
        var layer = cc.Node.create();
        layer.setPosition(0, 0);
        var bg = cc.LayerColor.create(cc.c4b(10, 6, 4, 215), Math.min(760, Math.max(260, text.length * 22 + 60)), 54);
        bg.setPosition(size.width / 2 - bg.getContentSize().width / 2, 104);
        layer.addChild(bg);
        var lab = cc.LabelTTF.create(text, "Microsoft YaHei", 20);
        lab.setPosition(size.width / 2, 104 + 27);
        lab.setColor(cc.c3b(250, 232, 190));
        layer.addChild(lab);
        scene.addChild(layer, 9000);
        layer.runAction(cc.Sequence.create(
            cc.FadeIn.create(0.15),
            cc.DelayTime.create(dur),
            cc.FadeOut.create(0.35),
            cc.CallFunc.create(function () { layer.removeFromParent(true); })
        ));
    }
};

LB.Alert = {
    show: function (scene, title, message, onClose) {
        var size = cc.Director.getInstance().getWinSize();
        var root = cc.Node.create();
        var dim = LB.makeBlocker();
        dim.setColor(cc.c3b(0, 0, 0));
        dim.setOpacity(170);
        root.addChild(dim, 0);

        var w = 560, h = 300;
        var panel = cc.LayerColor.create(cc.c4b(66, 44, 30, 255), w, h);
        panel.setPosition((size.width - w) / 2, (size.height - h) / 2);
        root.addChild(panel, 1);
        var border = cc.LayerColor.create(cc.c4b(196, 148, 82, 255), w - 10, h - 10);
        border.setPosition((size.width - w) / 2 + 5, (size.height - h) / 2 + 5);
        root.addChild(border, 1);
        var inner = cc.LayerColor.create(cc.c4b(58, 38, 26, 255), w - 16, h - 16);
        inner.setPosition((size.width - w) / 2 + 8, (size.height - h) / 2 + 8);
        root.addChild(inner, 2);

        var t = cc.LabelTTF.create(title, "Microsoft YaHei", 28);
        t.setPosition(size.width / 2, size.height / 2 + 96);
        t.setColor(cc.c3b(250, 224, 160));
        root.addChild(t, 3);

        var msg = cc.LabelTTF.create(message, "Microsoft YaHei", 19, cc.size(w - 80, 110), cc.TEXT_ALIGNMENT_CENTER);
        msg.setPosition(size.width / 2, size.height / 2 + 6);
        msg.setColor(cc.c3b(232, 214, 184));
        root.addChild(msg, 3);

        var btnBg = cc.LayerColor.create(cc.c4b(150, 102, 48, 255), 180, 52);
        btnBg.setPosition(size.width / 2 - 90, size.height / 2 - 112);
        root.addChild(btnBg, 3);
        var btnLabel = cc.LabelTTF.create("确定", "Microsoft YaHei", 22);
        btnLabel.setPosition(size.width / 2, size.height / 2 - 86);
        btnLabel.setColor(cc.c3b(255, 240, 205));
        root.addChild(btnLabel, 4);
        var that = this;
        var hitArea = cc.LayerColor.create(cc.c4b(0, 0, 0, 0), 180, 52);
        hitArea.setPosition(size.width / 2 - 90, size.height / 2 - 112);
        hitArea.setTouchMode(cc.TOUCH_ONE_BY_ONE);
        hitArea.setTouchEnabled(true);
        hitArea.onTouchBegan = function () { return true; };
        hitArea.onTouchEnded = function () {
            root.removeFromParent(true);
            if (onClose) onClose();
        };
        root.addChild(hitArea, 5);
        scene.addChild(root, 9500);
        LB.popIn(panel, 0.12);
        LB.popIn(inner, 0.12);
    }
};
