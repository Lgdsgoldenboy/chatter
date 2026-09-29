export type AnalyticsMetrics = {
  views: number;
  likes: number;
  comments: number;
  bookmarks: number;
};

export type AnalyticsStory = AnalyticsMetrics & {
  id: string;
  title: string;
  status: "draft" | "published";
};

export type AnalyticsResponse = {
  stories: AnalyticsStory[];
  totals: AnalyticsMetrics;
  limited: boolean;
};
