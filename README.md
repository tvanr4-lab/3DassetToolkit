# 3D & PBR Asset Toolkit

Клиентское веб-приложение для обработки 3D-ассетов и PBR-текстур прямо в браузере (100% client-side, без бэкенда).

## Инструменты

1. **Asset Packager & Renamer** — загрузка 3D-модели (`.fbx`, `.obj`, `.gltf`, `.glb`) и текстур (`.png`, `.jpg`, `.jpeg`, `.webp`, `.tga`), автоопределение типов карт, настройка шаблонов имён и суффиксов, превью дерева архива и экспорт в ZIP (`Meshes/`, `Textures/` или в корень).
2. **Normal Map Switcher (OpenGL ↔ DirectX)** — пакетная инверсия только зелёного канала (`G = 255 - G`), слайдер сравнения «До / После», настраиваемый суффикс (`_DX` / `_GL`), скачивание PNG или ZIP.
3. **Batch Texture Resizer** — массовое изменение разрешения (пресеты `512`–`4096` или кастомные `W × H`), сохранение пропорций, режим сглаживания (высокое / пиксель-арт), экспорт в PNG / JPEG / WebP.
4. **PBR Preset Converter** — конвертация между пресетами:
   - PBR Metallic / Roughness
   - PBR Specular / Glossiness
   - Unity Built-in (Standard)
   - Unity URP (Lit - Metallic)
   - Unity HDRP (Lit) с просмотром каналов `R / G / B / A`
5. **Texture Atlas & UV Remapper** — упаковка набора 3D-моделей и их PBR-текстур в единый атлас с edge dilation/bleed padding, пересчёт UV с учётом инверсии Y и экспорт в `.glb` / `.obj` + текстуры атласа в ZIP.
6. **Albedo to PBR Maps Generator** — генерация `Height`, `Normal` (Sobel 3×3, OpenGL/DirectX), `Roughness` и `Metallic` в реальном времени из Albedo, экспорт в полном разрешении.
7. **Seamless Texture Checker** — интерактивный вьюпорт с тайлингом `1×1`–`4×4`, `Offset 50%`, сеткой стыков, зумом колёсиком мыши и перемещением (Pan).

## Локальный запуск

```bash
npm install
npm run dev
```

## Сборка

```bash
npm run build
```

## Деплой на Render.com (Static Site через GitHub)

1. Создайте репозиторий на GitHub и запушьте этот проект:
   ```bash
   git remote add origin https://github.com/<USERNAME>/<REPO>.git
   git branch -M main
   git push -u origin main
   ```
2. Зайдите на [Render.com](https://render.com) → **New** → **Blueprint** (или **Static Site**).
3. Подключите ваш GitHub-репозиторий — Render автоматически подхватит настройки из [`render.yaml`](render.yaml):
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `./dist`
   - **Rewrite:** `/* -> /index.html`
