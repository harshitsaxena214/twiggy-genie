export function suggestionsAt(hour: number): string[] {
  if (hour >= 5 && hour < 11)
    return ["A light South Indian breakfast", "Idli sambar for two", "Something quick in 30 minutes"];
  if (hour >= 11 && hour < 16)
    return ["A filling lunch under 300", "Something spicy that arrives fast", "A healthy bowl"];
  if (hour >= 16 && hour < 19) return ["Evening chaat under 200", "Kuch teekha khana hai", "Something sweet"];
  return ["Dinner for two under 700", "Aaj kuch accha khila do", "Order my usual"];
}

export const indianHour = () =>
  Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(
      new Date(),
    ),
  );
