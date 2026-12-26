(function initLiquidGlass() {
    // 1. Uniquement sur Chromium (Chrome, Edge, Brave, Arc)
    const isChromium = Boolean(window.chrome) && !/Firefox/i.test(navigator.userAgent);
    if (!isChromium) return;

    // 2. Génère la carte de réfraction en Canvas (bords arrondis convexes)
    function createDisplacementMap(width, height, radius = 24) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        const imgData = ctx.createImageData(width, height);
        const data = imgData.data;

        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                // Distance par rapport aux bords (normalisée entre 0 et 1 sur la zone du biseau)
                const distLeft = x;
                const distRight = width - 1 - x;
                const distTop = y;
                const distBottom = height - 1 - y;

                let dx = 0;
                let dy = 0;

                if (distLeft < radius) dx = -(1 - distLeft / radius);
                else if (distRight < radius) dx = (1 - distRight / radius);

                if (distTop < radius) dy = -(1 - distTop / radius);
                else if (distBottom < radius) dy = (1 - distBottom / radius);

                // Courbe lissée
                const r = Math.round(128 + Math.sign(dx) * Math.pow(Math.abs(dx), 1.5) * 127);
                const g = Math.round(128 + Math.sign(dy) * Math.pow(Math.abs(dy), 1.5) * 127);

                const i = (y * width + x) * 4;
                data[i] = r;
                data[i + 1] = g;
                data[i + 2] = 128;
                data[i + 3] = 255;
            }
        }
        ctx.putImageData(imgData, 0, 0);
        return canvas.toDataURL('image/png');
    }

    // 3. Injecte le SVG avec un filtre simple (sans double feBlend qui bugge parfois sur Chrome)
    function injectSvgFilter(id, mapUrl, scale = 35) {
        let svg = document.getElementById('mm-liquid-svg');
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.id = 'mm-liquid-svg';
            svg.style.position = 'fixed';
            svg.style.width = '0';
            svg.style.height = '0';
            svg.style.pointerEvents = 'none';
            svg.style.zIndex = '-1';
            document.body.appendChild(svg);
        }

        if (document.getElementById(id)) return;

        const filter = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        filter.id = id;
        filter.setAttribute('x', '0%');
        filter.setAttribute('y', '0%');
        filter.setAttribute('width', '100%');
        filter.setAttribute('height', '100%');
        filter.setAttribute('color-interpolation-filters', 'sRGB');

        const feImage = document.createElementNS('http://www.w3.org/2000/svg', 'feImage');
        feImage.setAttribute('href', mapUrl);
        feImage.setAttribute('result', 'map');
        feImage.setAttribute('preserveAspectRatio', 'none');

        const feDisp = document.createElementNS('http://www.w3.org/2000/svg', 'feDisplacementMap');
        feDisp.setAttribute('in', 'SourceGraphic');
        feDisp.setAttribute('in2', 'map');
        feDisp.setAttribute('scale', String(scale));
        feDisp.setAttribute('xChannelSelector', 'R');
        feDisp.setAttribute('yChannelSelector', 'G');

        filter.appendChild(feImage);
        filter.appendChild(feDisp);
        svg.appendChild(filter);
    }

    // 4. Applique la classe dès que les éléments existent dans le DOM
    function apply() {
        const nav = document.querySelector('.navbar-inner');
        if (nav && !nav.classList.contains('is-liquid-glass')) {
            injectSvgFilter('mm-liquid-nav', createDisplacementMap(120, 70, 24), 40);
            nav.classList.add('is-liquid-glass');
            console.log('[Liquid Glass] Activé sur .navbar-inner');
        }

        const side = document.querySelector('.responsive-nav');
        if (side && !side.classList.contains('is-liquid-glass')) {
            injectSvgFilter('mm-liquid-side', createDisplacementMap(120, 120, 28), 40);
            side.classList.add('is-liquid-glass');
            console.log('[Liquid Glass] Activé sur .responsive-nav');
        }
    }

    // Observe l'injection dynamique (fetch + innerHTML)
    const observer = new MutationObserver(apply);
    observer.observe(document.body, { childList: true, subtree: true });
    apply();
})();