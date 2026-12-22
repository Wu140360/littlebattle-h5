/**
 * LittleBattle H5 entry - bootstraps Cocos2d-html5 and the ported game.
 */
var LittleBattleApp = cc.Application.extend({
    config: document['ccConfig'],
    ctor: function () {
        this._super();
        cc.COCOS2D_DEBUG = this.config['COCOS2D_DEBUG'];
        cc.initDebugSetting();
        cc.setup(this.config['tag']);
        cc.AppController.shareAppController().didFinishLaunchingWithOptions();
    },
    applicationDidFinishLaunching: function () {
        cc.EGLView.getInstance().resizeWithBrowserSize(true);
        cc.EGLView.getInstance().setDesignResolutionSize(LB.DESIGN_W, LB.DESIGN_H, cc.RESOLUTION_POLICY.SHOW_ALL);
        var director = cc.Director.getInstance();
        director.setDisplayStats(false);
        director.setAnimationInterval(1 / 60);
        cc.FileUtils.getInstance().setSearchPaths(["assets"]);

        try {
            LB.Data.init();
            LB.Store.load();
        } catch (e) {
            window.__err = String(e);
            console.error("data init failed", e);
        }

        var tip = document.getElementById("boot-tip");
        if (tip && tip.parentNode) tip.parentNode.removeChild(tip);

        var qs = window.location.search || "";
        window.LB_DEBUG = qs.indexOf("debug") >= 0;
        director.runWithScene(LB.BootScene.create());
        return true;
    }
});
window.__app = new LittleBattleApp();
