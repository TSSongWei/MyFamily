/* 家序 — 未登录时的空数据结构（不含任何演示内容） */
(function () {
  'use strict';

  window.FV_DATA = {
    currentUser: { name: '未登录', role: '访客', initial: '访', color: '#36624F', soft: '#DCE9DF' },
    family: { name: '家庭空间', members: 0 },
    members: [],
    categories: [],
    assets: [],
    growth: {},
    notes: [],
    devices: [],
    recentSearches: [],
    storage: { usedMb: 0, totalMb: 1024, encryptedCount: 0, fileCount: 0 }
  };
})();
