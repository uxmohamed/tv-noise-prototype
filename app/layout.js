import "./globals.css";

export const metadata = {
  title: "TV Noise",
  description: "Interactive CRT-style TV static built with Next.js.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
