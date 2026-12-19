(function () {
    // 只加载主题设置，不自动加载上次的画布内容
    const isDark = localStorage.getItem("md-darkmode");
    if (!isDark && isDark !== null) document.body.classList.add("inverted");
    
})();