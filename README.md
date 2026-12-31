# BORSA101

Ücretsiz Borsa İstanbul analiz ve tarama arayüzü.

```bash
npm install
npm run dev
```

Lisanslı piyasa verisi yoksa uygulama fiyat uydurmaz. Yerel geliştirmede örnek seri için:

```bash
BORSA101_DEV_FIXTURE=1 npm run dev
```

Bu örnek üretimde kapalıdır ve piyasa verisi değildir.

```bash
npm test
npm run typecheck
npm run lint
npm run build
```
