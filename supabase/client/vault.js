// =========================================================
// 家序 · 浏览器端加密上传 / 下载（ESM 入口）
// 实现位于 vault-core.js（经典脚本，挂载到 window.FVVault），
// 这样同一份代码既能被 <script> 直接加载，也能被 ESM 导入。
// 口令永不上传。加密包格式：FVLT v1
// =========================================================

import './vault-core.js';

const V = window.FVVault;

export const encryptFile = V.encryptFile;
export const decryptFile = V.decryptFile;
export const uploadEncryptedAsset = V.uploadEncryptedAsset;
export const downloadEncryptedAsset = V.downloadEncryptedAsset;
export const searchFamilyAssets = V.searchFamilyAssets;
export const buildFamilyIndex = V.buildFamilyIndex;
export const createFamily = V.createFamily;
export const vaultCrypto = V.vaultCrypto;
