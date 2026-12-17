(() => {
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatINR(amount) {
    return `₹${Number(amount || 0).toLocaleString("en-IN")}`;
  }

  function resolveAssetUrl(url) {
    if (!url) return "";
    if ((url.startsWith("posters/") || url.startsWith("images/")) && window.location.protocol === "file:") {
      return `../public/${url}`;
    }
    return url;
  }

  function getPosterSrc(movie) {
    return resolveAssetUrl(movie.posterUrl || movie.fallbackPoster || "");
  }

  function getFallbackSrc(movie) {
    return resolveAssetUrl(movie.fallbackPoster || `posters/${movie.id}.svg`);
  }

  function showToast(message, isError = false) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast show${isError ? " error" : ""}`;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      toast.className = "toast";
    }, 3400);
  }

  window.IMoviesUI = {
    escapeHtml,
    formatINR,
    resolveAssetUrl,
    getPosterSrc,
    getFallbackSrc,
    showToast,
  };
})();
