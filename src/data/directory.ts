/** Sembol dizini. Fiyat, üyelik veya temel oran içermez. Tam BIST evreni değildir. */
export type DirectoryEntry = {
  ticker: string;
  name: string;
};

export const DIRECTORY: DirectoryEntry[] = [
  { ticker: "GARAN", name: "Garanti BBVA" },
  { ticker: "AKBNK", name: "Akbank" },
  { ticker: "YKBNK", name: "Yapı Kredi" },
  { ticker: "ISCTR", name: "İş Bankası C" },
  { ticker: "VAKBN", name: "Vakıfbank" },
  { ticker: "ASELS", name: "Aselsan" },
  { ticker: "KCHOL", name: "Koç Holding" },
  { ticker: "SAHOL", name: "Sabancı Holding" },
  { ticker: "EREGL", name: "Ereğli Demir Çelik" },
  { ticker: "TUPRS", name: "Tüpraş" },
  { ticker: "BIMAS", name: "BİM Mağazaları" },
  { ticker: "MGROS", name: "Migros" },
  { ticker: "ULKER", name: "Ülker Bisküvi" },
  { ticker: "FROTO", name: "Ford Otosan" },
  { ticker: "TOASO", name: "Tofaş Oto" },
  { ticker: "THYAO", name: "Türk Hava Yolları" },
  { ticker: "PGSUS", name: "Pegasus" },
  { ticker: "TCELL", name: "Turkcell" },
  { ticker: "TTKOM", name: "Türk Telekom" },
  { ticker: "ENKAI", name: "Enka İnşaat" },
  { ticker: "EKGYO", name: "Emlak Konut GYO" },
  { ticker: "SISE", name: "Şişecam" },
  { ticker: "PETKM", name: "Petkim" },
  { ticker: "SASA", name: "SASA Polyester" },
  { ticker: "LOGO", name: "Logo Yazılım" },
  { ticker: "KAREL", name: "Karel Elektronik" },
  { ticker: "ANHYT", name: "Anadolu Hayat Emeklilik" },
  { ticker: "TURSG", name: "Türkiye Sigorta" },
  { ticker: "ARCLK", name: "Arçelik" },
  { ticker: "VESTL", name: "Vestel" },
  { ticker: "TKFEN", name: "Tekfen Holding" },
  { ticker: "AKSA", name: "Aksa Akrilik" },
];

export function findSymbol(ticker: string): DirectoryEntry | null {
  const key = ticker.trim().toUpperCase();
  return DIRECTORY.find((item) => item.ticker === key) ?? null;
}
