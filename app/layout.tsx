import "./globals.css";

export const metadata = {
  title: "Hood Research Department",
  description: "Where hood logic meets real science.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="bg-white text-black">
        <header className="border-b">
          <div className="max-w-[900px] mx-auto px-6 py-4 flex justify-between items-center">
            <div className="font-bold tracking-wide">
              HOOD RESEARCH DEPARTMENT
            </div>
            <nav className="space-x-6">
              <a href="/" className="hover:underline">
                Home
              </a>
              <a href="/archive" className="hover:underline">
                Archive
              </a>
              <a href="/admin" className="hover:underline">
                Admin
              </a>
            </nav>
          </div>
        </header>

        {children}
      </body>
    </html>
  );
}