type ShareCardProps = {
  title?: string;
  author?: string;
  category?: string;
};

function shorten(value: string, maximum: number) {
  const characters = Array.from(value.trim());

  return characters.length > maximum
    ? `${characters.slice(0, maximum - 1).join("")}…`
    : characters.join("");
}

export default function ShareCard({ title, author, category }: ShareCardProps) {
  const heading = title
    ? shorten(title, 140)
    : "Room for words.\nSpace for thought.";

  const fontSize = title
    ? heading.length > 95
      ? 48
      : heading.length > 55
        ? 60
        : 76
    : 84;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        width: "100%",
        height: "100%",
        padding: "48px 64px",
        backgroundColor: "#13251d",
        color: "#f7f7ef",
        fontFamily: "sans-serif",
        border: "12px solid #a4dbb5",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 48,
            fontWeight: 700,
            color: "#a4dbb5",
            letterSpacing: "-2px",
          }}
        >
          chatter.
        </div>

        <div
          style={{
            display: "flex",
            fontSize: 20,
            color: "#a4dbb5",
            textTransform: "uppercase",
            letterSpacing: "3px",
          }}
        >
          {shorten(category || "For readers and writers", 35)}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          flexGrow: 1,
          paddingTop: 24,
          paddingBottom: 24,
          fontSize,
          fontWeight: 700,
          lineHeight: 1.12,
          letterSpacing: "-2px",
          whiteSpace: "pre-wrap",
          wordBreak: "break-word",
          overflow: "hidden",
        }}
      >
        {heading}
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderTop: "1px solid #52705d",
          paddingTop: 24,
          gap: 24,
        }}
      >
        <div
          style={{
            display: "flex",
            fontSize: 23,
            color: "#d5e5d9",
          }}
        >
          {author
            ? `By ${shorten(author, 60)}`
            : "Thoughtful stories. Meaningful conversations."}
        </div>

        <div
          style={{
            display: "flex",
            flexShrink: 0,
            fontSize: 20,
            color: "#a4dbb5",
          }}
        >
          {title ? "Read on Chatter" : "Find your next read"}
        </div>
      </div>
    </div>
  );
}
