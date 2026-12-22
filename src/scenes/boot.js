/**
 * Boot / loading scene. Preloads the engine-side sprite sheets that originate from the APK.
 */
LB.BootScene = cc.Scene.extend({
    ctor: function () {
        this._super();
        var size = cc.Director.getInstance().getWinSize();
        this._size = size;
        var that = this;
        var bg = cc.LayerColor.create(cc.c4b(22, 12, 10, 255));
        this.addChild(bg);
        bg.setTouchMode(cc.TOUCH_ONE_BY_ONE);
        bg.setTouchEnabled(true);
        bg.onTouchBegan = function () { return true; };
        bg.onTouchEnded = function () { that.onTouchEnded(); };

        var logo = cc.Sprite.create("logo.png");
        logo.setPosition(size.width / 2, size.height / 2 + 170);
        logo.setScale(1.5);
        this.addChild(logo, 2);

        var title = cc.LabelTTF.create("小小战役 · 网页移植版", "Microsoft YaHei", 28);
        title.setPosition(size.width / 2, size.height / 2 + 36);
        title.setColor(cc.c3b(244, 218, 166));
        this.addChild(title, 2);

        var sub = cc.LabelTTF.create("Cocos2d-x → Cocos2d-html5 v2.2.3  ·  原版资源与关卡数据", "Microsoft YaHei", 15);
        sub.setPosition(size.width / 2, size.height / 2 + 2);
        sub.setColor(cc.c3b(170, 148, 120));
        this.addChild(sub, 2);

        // progress bar
        var barBg = cc.LayerColor.create(cc.c4b(52, 38, 32, 255), 440, 14);
        barBg.setPosition(size.width / 2 - 220, size.height / 2 - 110);
        this.addChild(barBg, 2);
        this._bar = cc.LayerColor.create(cc.c4b(232, 182, 84, 255), 2, 14);
        this._bar.setPosition(size.width / 2 - 220, size.height / 2 - 110);
        this.addChild(this._bar, 3);

        this._tip = cc.LabelTTF.create("正在加载资源 0%", "Microsoft YaHei", 16);
        this._tip.setPosition(size.width / 2, size.height / 2 - 140);
        this._tip.setColor(cc.c3b(220, 196, 160));
        this.addChild(this._tip, 2);

        this._hint = cc.LabelTTF.create("点击屏幕开始", "Microsoft YaHei", 22);
        this._hint.setPosition(size.width / 2, size.height / 2 - 200);
        this._hint.setColor(cc.c3b(255, 226, 150));
        this._hint.setVisible(false);
        this.addChild(this._hint, 2);

        this._started = false;
        this._beginLoad();
    },

    _beginLoad: function () {
        var that = this;
        var images = LB.Assets.coreImageList();
        LB.Assets.preloadImages(images, function (p) {
            var w = Math.max(2, Math.round(440 * p));
            that._bar.setContentSize(cc.size(w, 14));
            that._tip.setString("正在加载资源 " + Math.round(p * 100) + "%");
        }, function () {
            LB.Assets.registerAllCoreSheets();
            that._bar.setContentSize(cc.size(440, 14));
            that._tip.setString("资源就绪");
            that._hint.setVisible(true);
            that._hint.runAction(cc.RepeatForever.create(cc.Sequence.create(
                cc.FadeTo.create(0.6, 120), cc.FadeTo.create(0.6, 255)
            )));
        });
    },

    onTouchEnded: function (touch, event) {
        if (this._started || !this._hint.isVisible()) return;
        this._started = true;
        LB.Assets.playEffect("sound/click_1.ogg");
        var scene = LB.StageScene.create();
        cc.Director.getInstance().replaceScene(cc.TransitionFade.create(0.35, scene));
    }
});

LB.BootScene.create = function () { return new LB.BootScene(); };
