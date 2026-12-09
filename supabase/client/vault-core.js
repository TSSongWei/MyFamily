// =========================================================
// 家序 · 浏览器端加密上传 / 下载（经典脚本版本）
// 口令永不上传。加密包格式：FVLT v1
//
// header (37 bytes) = magic(4) + version(1) + salt(16) +
//                     iv(12) + iterations(4, big-endian)
// body = AES-256-GCM ciphertext + 16-byte auth tag
//
// 同时提供 ESM 包装：vault.js 从 window.FVVault 重新导出。
// =========================================================
(function () {
  'use strict';

  const MAGIC = [0x46, 0x56, 0x4c, 0x54]; // "FVLT"
  const VERSION = 1;
  const SALT_BYTES = 16;
  const IV_BYTES = 12;
  const HEADER_BYTES = 37;
  const PBKDF2_ITERATIONS = 310_000;
  // Leave room for the 37-byte header + 16-byte GCM tag under the bucket cap.
  const MAX_FILE_BYTES = 100 * 1024 * 1024 - 1024;
  const BUCKET = 'vault';

  function toBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
  }

  function fromBase64(text) {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }

  function normalizePassphrase(passphrase) {
    return String(passphrase || '').normalize('NFKC');
  }

  function inferAssetType(file) {
    if (file.type.startsWith('image/')) return 'photo';
    if (file.type.startsWith('video/')) return 'video';
    if (/\.(zip|rar|7z|tar|gz)$/i.test(file.name)) return 'archive';
    return 'document';
  }

  function inferFormat(file) {
    const ext = String(file.name || '').split('.').pop();
    return ext && ext.length <= 6 ? ext.toUpperCase() : 'FILE';
  }

  async function deriveKey(passphrase, salt, iterations) {
    const encoded = new TextEncoder().encode(normalizePassphrase(passphrase));
    const material = await crypto.subtle.importKey(
      'raw',
      encoded,
      'PBKDF2',
      false,
      ['deriveKey'],
    );
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
  }

  /**
   * Encrypt a File/Blob completely in the browser.
   * @returns {{ blob: Blob, salt: Uint8Array, iv: Uint8Array, iterations: number }}
   */
  async function encryptFile(file, passphrase) {
    if (!(window.crypto && window.crypto.subtle)) throw new Error('SECURE_CONTEXT_REQUIRED');
    if (!(file instanceof Blob)) throw new Error('FILE_REQUIRED');
    if (!normalizePassphrase(passphrase) || normalizePassphrase(passphrase).length < 8) {
      throw new Error('PASSPHRASE_TOO_SHORT');
    }
    if (file.size > MAX_FILE_BYTES) throw new Error('FILE_TOO_LARGE');

    const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
    const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
    const key = await deriveKey(passphrase, salt, PBKDF2_ITERATIONS);

    const header = new Uint8Array(HEADER_BYTES);
    header.set(MAGIC, 0);
    header[4] = VERSION;
    header.set(salt, 5);
    header.set(iv, 21);
    new DataView(header.buffer).setUint32(33, PBKDF2_ITERATIONS, false);

    const plaintext = await file.arrayBuffer();
    const ciphertext = await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv, additionalData: header },
      key,
      plaintext,
    );

    return {
      blob: new Blob([header, ciphertext], { type: 'application/octet-stream' }),
      salt,
      iv,
      iterations: PBKDF2_ITERATIONS,
    };
  }

  /**
   * Decrypt an FVLT package in the browser.
   * @returns {Promise<Blob>}
   */
  async function decryptFile(blob, passphrase) {
    if (!(window.crypto && window.crypto.subtle)) throw new Error('SECURE_CONTEXT_REQUIRED');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    if (bytes.length <= HEADER_BYTES) throw new Error('INVALID_PACKAGE');
    if (MAGIC.some((byte, index) => bytes[index] !== byte)) throw new Error('INVALID_MAGIC');
    if (bytes[4] !== VERSION) throw new Error('UNSUPPORTED_VERSION');

    const header = bytes.slice(0, HEADER_BYTES);
    const salt = bytes.slice(5, 21);
    const iv = bytes.slice(21, 33);
    const iterations = new DataView(bytes.buffer, bytes.byteOffset + 33, 4).getUint32(0, false);
    if (iterations < 100_000 || iterations > 1_000_000) throw new Error('INVALID_KDF_PARAMS');

    const key = await deriveKey(passphrase, salt, iterations);
    const ciphertext = bytes.slice(HEADER_BYTES);

    try {
      const plaintext = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv, additionalData: header },
        key,
        ciphertext,
      );
      return new Blob([plaintext], { type: 'application/octet-stream' });
    } catch {
      throw new Error('WRONG_PASSPHRASE_OR_CORRUPTED_FILE');
    }
  }

  async function uploadEncryptedAsset(options) {
    const {
      supabase,
      familyId,
      ownerMemberId,
      categoryId,
      file,
      passphrase,
      title,
      description = '',
      space = 'life',
      assetType,
      format,
      expiresOn = null,
      tags = [],
      onProgress = () => {},
    } = options;

    if (!file) throw new Error('FILE_REQUIRED');
    if (!title?.trim()) throw new Error('TITLE_REQUIRED');

    const { data: authData, error: authError } = await supabase.auth.getUser();
    const user = authData?.user;
    if (authError || !user) throw new Error('AUTH_REQUIRED');

    onProgress({ phase: 'encrypting', ratio: 0.15 });
    const encrypted = await encryptFile(file, passphrase);
    onProgress({ phase: 'encrypting', ratio: 0.55 });

    // familyId/uploaderId/... lets Storage RLS allow the uploader (but not
    // other members) to clean up their own ciphertext if metadata insert fails.
    const storagePath = `${familyId}/${user.id}/${crypto.randomUUID()}.fvault`;
    const { error: uploadError } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, encrypted.blob, {
        contentType: 'application/octet-stream',
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) throw uploadError;
    onProgress({ phase: 'indexing', ratio: 0.85 });

    const { data: asset, error: insertError } = await supabase
      .from('assets')
      .insert({
        family_id: familyId,
        owner_member_id: ownerMemberId,
        category_id: categoryId,
        title: title.trim(),
        description,
        asset_type: assetType || inferAssetType(file),
        space,
        format: format || inferFormat(file),
        size_bytes: encrypted.blob.size,
        source: 'vault',
        storage_path: storagePath,
        encryption_algorithm: 'AES-256-GCM',
        encryption_kdf: 'PBKDF2-SHA256',
        encryption_salt: toBase64(encrypted.salt),
        encryption_iv: toBase64(encrypted.iv),
        encryption_iterations: encrypted.iterations,
        encryption_version: VERSION,
        expires_on: expiresOn,
        tags,
      })
      .select()
      .single();

    if (insertError) {
      // Avoid orphaned ciphertexts if metadata insert is rejected by RLS.
      await supabase.storage.from(BUCKET).remove([storagePath]);
      throw insertError;
    }

    onProgress({ phase: 'done', ratio: 1 });
    return asset;
  }

  function triggerDownload(blob, fileName) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // 签名 URL 由 Supabase 生成，指向 *.supabase.co；国内网络可能直连不了，
  // 统一改写为当前客户端使用的代理地址。
  function viaProxy(supabase, url) {
    if (!url) return url;
    try {
      const target = new URL(url);
      const base = new URL(supabase.supabaseUrl);
      target.protocol = base.protocol;
      target.host = base.host;
      const prefix = base.pathname.replace(/\/+$/, '');
      target.pathname = prefix + target.pathname;
      return target.toString();
    } catch {
      return url;
    }
  }

  /**
   * Ask the Edge Function for a 5-minute signed URL, then decrypt locally.
   */
  async function downloadEncryptedAsset(supabase, asset, passphrase) {
    const { data, error } = await supabase.functions.invoke('signed-download', {
      body: { assetId: asset.id },
    });
    if (error) throw error;
    if (!data?.signedUrl) throw new Error('SIGNED_URL_MISSING');

    const response = await fetch(viaProxy(supabase, data.signedUrl));
    if (!response.ok) throw new Error('DOWNLOAD_FAILED');

    const plaintext = await decryptFile(await response.blob(), passphrase);
    const safeTitle = String(asset.title || '家序资料').replace(/[\\/:*?"<>|]/g, '_');
    triggerDownload(plaintext, `${safeTitle}.${String(asset.format || 'bin').toLowerCase()}`);
    return { expiresIn: data.expiresIn };
  }

  /**
   * Search assets using the server-side trigram RPC.
   */
  async function searchFamilyAssets(supabase, familyId, query = '', filters = {}) {
    const { data, error } = await supabase.rpc('search_assets', {
      p_family_id: familyId,
      p_query: query,
      p_owner_member_id: filters.ownerMemberId || null,
      p_category_id: filters.categoryId || null,
      p_space: filters.space || null,
      p_status: filters.status || null,
    });
    if (error) throw error;
    return data || [];
  }

  /**
   * Build the same flattened index that powers the "一键索引" export.
   */
  async function buildFamilyIndex(supabase, familyId) {
    const { data, error } = await supabase.rpc('build_family_index', {
      p_family_id: familyId,
    });
    if (error) throw error;
    return data || [];
  }

  async function createFamily(supabase, name, displayName) {
    const { data, error } = await supabase.rpc('create_family', {
      p_name: name,
      p_display_name: displayName || null,
    });
    if (error) throw error;
    return data;
  }

  window.FVVault = {
    encryptFile,
    decryptFile,
    uploadEncryptedAsset,
    downloadEncryptedAsset,
    searchFamilyAssets,
    buildFamilyIndex,
    createFamily,
    vaultCrypto: {
      VERSION,
      PBKDF2_ITERATIONS,
      MAX_FILE_BYTES,
      toBase64,
      fromBase64,
    },
  };
})();
