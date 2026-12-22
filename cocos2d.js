(function () {
    var d = document;
    var c = {
        COCOS2D_DEBUG: 2,
        box2d: false,
        chipmunk: false,
        showFPS: false,
        loadExtension: true,
        frameRate: 60,
        renderMode: 0,
        tag: 'gameCanvas',
        engineDir: 'frameworks/cocos2d-html5/cocos2d/',
        appFiles: [
            'src/core/utils.js',
            'src/resource.js',
            'src/core/data.js',
            'src/core/store.js',
            'src/core/ui.js',
            'src/game/entities.js',
            'src/game/battle.js',
            'src/scenes/boot.js',
            'src/scenes/stage.js',
            'src/scenes/battle.js'
        ]
    };

    window.ccConfig = document.ccConfig = c;

    window.addEventListener('DOMContentLoaded', function () {
        var s = d.createElement('script');
        s.src = c.engineDir + 'jsloader.js';
        s.id = 'cocos2d-html5';
        d.body.appendChild(s);
    });
})();
