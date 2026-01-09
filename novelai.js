"use strict";

/**
 * NovelAI 上游请求与 Zip 解包（Node 版）
 * - 使用 got(http2) 提升与上游兼容性（对齐 Python httpx(http2=True)）
 * - 使用 adm-zip 解压 image_0.png
 * - 导出 generateT2I / generateI2I / generateInpaint
 */

const path = require("path");
const fs = require("fs");
const fse = require("fs-extra");
const AdmZip = require("adm-zip");
const axios = require("axios");

const NOVELAI_ENDPOINT = "https://image.novelai.net/ai/generate-image";
const ROOT = __dirname;

// ---------- 公共工具 ----------
function randSeed(seed) {
  if (seed === undefined || seed === null || Number(seed) === -1) {
    // 10 位随机数（与 Python 版一致范围）
    const min = 1_000_000_000;
    const max = 9_999_999_999;
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  return Number(seed);
}

function ensureX64(n) {
  const val = Number(n || 0);
  if (!val || val <= 64) return 64;
  if (val % 64 === 0) return val;
  const fract = (val / 64) % 1;
  return fract >= 0.5 ? (Math.floor(val / 64) + 1) * 64 : Math.floor(val / 64) * 64;
}

function asDataUriPng(b64) {
  return `data:image/png;base64,${b64}`;
}

function headers(key) {
  if (!key) throw new Error("未配置 key，请先在配置中设置 key。");
  return {
    Accept: "application/zip, */*;q=0.5",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8,en-GB;q=0.7,en-US;q=0.6",
    Authorization: `Bearer ${key}`,
    "Content-Type": "application/json",
    Origin: "https://novelai.net",
    Referer: "https://novelai.net/",
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/106.0.0.0 Safari/537.36",
  };
}

async function postAndUnzipImage(payload, key, maxRetries = 5, backoff = 1.5) {
  let attempt = 0;
  while (true) {
    attempt += 1;
    let resp;
    try {
      resp = await axios.post(NOVELAI_ENDPOINT, payload, {
        headers: headers(key),
        responseType: "arraybuffer",
        validateStatus: () => true,
        timeout: 120000,
      });

      const status = resp.status || 0;
      const bodyBuf = Buffer.from(resp.data);
      if (status === 429 && attempt <= maxRetries) {
        await new Promise((r) => setTimeout(r, backoff * attempt * 1000));
        continue;
      }
      if (status < 200 || status >= 300) {
        // 尝试解析上游错误 json
        let detail;
        try {
          detail = JSON.parse(bodyBuf.toString("utf-8"));
        } catch {
          detail = bodyBuf.toString("utf-8");
        }
        throw new Error(`上游生成失败（HTTP ${status}）: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
      }

      const zip = new AdmZip(bodyBuf);
      const entry = zip.getEntry("image_0.png");
      if (!entry) {
        throw new Error("Zip 内容缺少 image_0.png");
      }
      const data = entry.getData();
      return data;
    } catch (err) {
      if (attempt > maxRetries) {
        // 最终失败
        throw err;
      }
      // 对网络错误简单重试
      await new Promise((r) => setTimeout(r, backoff * attempt * 1000));
    }
  }
}

function ensureDir(p) {
  fse.ensureDirSync(p);
}

function saveImageBytes(buf, folder) {
  ensureDir(folder);
  const name = `${Date.now()}_${Math.floor(Math.random() * 9000 + 1000)}.png`;
  const full = path.join(folder, name);
  fs.writeFileSync(full, buf);
  return full;
}

function toB64(buf) {
  return Buffer.from(buf).toString("base64");
}

// ---------- 构造 payload ----------
function buildT2IJson(cfg, { prompt, negative, width, height, scale, steps, sampler, noise_schedule, seed, variety, decrisp, cfg_rescale }) {
  const isV4 = (cfg.model || "").includes("nai-diffusion-4");

  if (isV4) {
    let resolvedSampler = sampler || cfg.sampler || "k_euler";
    if (resolvedSampler === "ddim_v3") resolvedSampler = "k_euler";
    const params = {
      params_version: 3,
      width: Number(width),
      height: Number(height),
      scale: Number(scale ?? cfg.scale),
      sampler: resolvedSampler,
      steps: Number(steps ?? cfg.steps),
      n_samples: 1,
      ucPreset: cfg.uc_preset,
      qualityToggle: !!cfg.quality_toggle,
      autoSmea: true,
      dynamic_thresholding: !!(decrisp ?? false),
      controlnet_strength: 1,
      legacy: false,
      add_original_image: false,
      cfg_rescale: Number(cfg_rescale ?? cfg.cfg_rescale),
      legacy_v3_extend: false,
      seed: randSeed(seed),
      use_coords: false,
      legacy_uc: !!cfg.legacy_uc,
      characterPrompts: [],
      negative_prompt: negative || "",
      reference_image_multiple: [],
      reference_information_extracted_multiple: [],
      reference_strength_multiple: [],
      deliberate_euler_ancestral_bug: false,
      prefer_brownian: true,
      stream: "msgpack",
    };
    return {
      input: prompt,
      model: cfg.model,
      action: "generate",
      parameters: {
        ...params,
        v4_prompt: {
          caption: { base_caption: prompt, char_captions: [] },
          use_coords: false,
          use_order: true,
        },
        v4_negative_prompt: {
          caption: { base_caption: negative || "", char_captions: [] },
          legacy_uc: !!cfg.legacy_uc,
        },
      },
      use_new_shared_trial: true,
    };
  }

  // 非 v4：skip_cfg_above_sigma 根据 variety + 模型决定
  const modelName = String(cfg.model || "").toLowerCase();
  let skipVal = null;
  if (variety) {
    if (modelName.includes("nai-diffusion-4-5")) skipVal = 58;
    else if (modelName.includes("nai-diffusion-4")) skipVal = 19.343056794463642;
    else skipVal = 19;
  }

  const resolvedSampler = sampler || cfg.sampler || "k_euler";
  const payload = {
    input: prompt,
    model: cfg.model,
    action: "generate",
    parameters: {
      params_version: 3,
      width: Number(width),
      height: Number(height),
      scale: Number(scale ?? cfg.scale),
      sampler: resolvedSampler,
      steps: Number(steps ?? cfg.steps),
      n_samples: 1,
      ucPreset: cfg.uc_preset,
      qualityToggle: !!cfg.quality_toggle,
      sm: false,
      sm_dyn: false,
      dynamic_thresholding: !!(decrisp ?? false),
      controlnet_strength: 1,
      legacy: false,
      add_original_image: false,
      uncond_scale: 1,
      cfg_rescale: Number(cfg_rescale ?? cfg.cfg_rescale),
      legacy_v3_extend: false,
      skip_cfg_above_sigma: skipVal,
      seed: randSeed(seed),
      negative_prompt: negative || "",
      reference_image_multiple: [],
      reference_information_extracted_multiple: [],
      reference_strength_multiple: [],
    },
  };
  // 仅当 sampler 不是 ddim_v3 时发送 noise_schedule
  if (noise_schedule && resolvedSampler !== "ddim_v3") {
    payload.parameters.noise_schedule = noise_schedule;
  }
  return payload;
}

function buildI2IJson(cfg, { positive, negative, image_base64, width, height, scale, steps, sampler, noise_schedule, strength, noise, seed, variety, decrisp, cfg_rescale }) {
  const payload = {
    input: positive,
    model: cfg.model,
    action: "img2img",
    parameters: {
      width: Number(width ?? 768),
      height: Number(height ?? 768),
      scale: Number(scale ?? cfg.scale),
      sampler: sampler || cfg.sampler,
      steps: Number(steps ?? cfg.steps),
      n_samples: 1,
      strength: Number(strength ?? 0.5),
      noise: Number(noise ?? 0.0),
      ucPreset: cfg.uc_preset,
      qualityToggle: !!cfg.quality_toggle,
      sm: false,
      sm_dyn: false,
      dynamic_thresholding: !!(decrisp ?? false),
      controlnet_strength: 1,
      legacy: false,
      add_original_image: false,
      uncond_scale: 1,
      cfg_rescale: Number(cfg_rescale ?? cfg.cfg_rescale),
      legacy_v3_extend: false,
      skip_cfg_above_sigma: variety ? 58 : null,
      params_version: 3,
      seed: randSeed(seed),
      image: image_base64,
      extra_noise_seed: randSeed(seed),
      negative_prompt: negative || "",
      reference_image_multiple: [],
      reference_information_extracted_multiple: [],
      reference_strength_multiple: [],
    },
  };
  if (noise_schedule) {
    payload.parameters.noise_schedule = noise_schedule;
  }
  return payload;
}

function buildInpaintJson(cfg, { positive, negative, image_base64, mask_base64, add_original_image, width, height, scale, steps, sampler, noise_schedule, strength, noise, seed, variety, decrisp, cfg_rescale }) {
  // Python 逻辑：某些模型强制使用 v3 inpainting
  const special = ["nai-diffusion-2", "nai-diffusion-4-curated-preview", "nai-diffusion-4-full"];
  const model = special.includes(cfg.model)
    ? "nai-diffusion-3-inpainting"
    : `${cfg.model}-inpainting`;

  const payload = {
    input: positive,
    model,
    action: "infill",
    parameters: {
      width: Number(width ?? 768),
      height: Number(height ?? 768),
      scale: Number(scale ?? cfg.scale),
      sampler: sampler || cfg.sampler,
      steps: Number(steps ?? cfg.steps),
      n_samples: 1,
      strength: Number(strength ?? 0.5),
      noise: Number(noise ?? 0.0),
      ucPreset: cfg.uc_preset,
      qualityToggle: !!cfg.quality_toggle,
      sm: false,
      sm_dyn: false,
      dynamic_thresholding: !!(decrisp ?? false),
      controlnet_strength: 1,
      legacy: false,
      add_original_image: !!add_original_image,
      uncond_scale: 1,
      cfg_rescale: Number(cfg_rescale ?? cfg.cfg_rescale),
      legacy_v3_extend: false,
      skip_cfg_above_sigma: variety ? 58 : null,
      params_version: 3,
      seed: randSeed(seed),
      image: image_base64,
      mask: mask_base64,
      extra_noise_seed: randSeed(seed),
      negative_prompt: negative || "",
      reference_image_multiple: [],
      reference_information_extracted_multiple: [],
      reference_strength_multiple: [],
    },
  };
  if (noise_schedule) {
    payload.parameters.noise_schedule = noise_schedule;
  }
  return payload;
}

// ---------- 生成导出 ----------
async function generateT2I(cfg, args) {
  const width = ensureX64(args.width ?? 768);
  const height = ensureX64(args.height ?? 768);
  const payload = buildT2IJson(cfg, { ...args, width, height });
  const img = await postAndUnzipImage(payload, cfg.key || "");
  const baseDir = cfg.output_dir || path.join(ROOT, "output");
  const folder = path.join(baseDir, "t2i");
  const savedPath = saveImageBytes(img, folder);
  return { dataUri: asDataUriPng(toB64(img)), savedPath };
}

async function generateI2I(cfg, args) {
  const width = args.width != null ? ensureX64(args.width) : null;
  const height = args.height != null ? ensureX64(args.height) : null;
  const payload = buildI2IJson(cfg, { ...args, width, height });
  const img = await postAndUnzipImage(payload, cfg.key || "");
  const baseDir = cfg.output_dir || path.join(ROOT, "output");
  const folder = path.join(baseDir, "i2i");
  const savedPath = saveImageBytes(img, folder);
  return { dataUri: asDataUriPng(toB64(img)), savedPath };
}

async function generateInpaint(cfg, args) {
  const width = args.width != null ? ensureX64(args.width) : null;
  const height = args.height != null ? ensureX64(args.height) : null;
  const payload = buildInpaintJson(cfg, { ...args, width, height });
  const img = await postAndUnzipImage(payload, cfg.key || "");
  const baseDir = cfg.output_dir || path.join(ROOT, "output");
  const folder = path.join(baseDir, "inpaint");
  const savedPath = saveImageBytes(img, folder);
  return { dataUri: asDataUriPng(toB64(img)), savedPath };
}

module.exports = {
  ensureX64,
  generateT2I,
  generateI2I,
  generateInpaint,
};