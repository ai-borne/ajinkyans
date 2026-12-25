import { webPhotoSource } from "./photo-source-web";

/**
 * Where the photographs a member adds come from. The website's version is in lib/photo-source-web.ts. An Android or iPhone app puts the
 * phone's own picker behind the same shape, and hands over each photograph as a file with the date it was taken still in it, because
 * that is where the upload reads the date (lib/capture-day.ts).
 */
export type PhotoSource = {
  /**
   * Shows the member their photographs, to choose up to `limit` of them; none come back if they change their mind. To be called while
   * their tap is being answered: a browser opens nothing later than that. Not every device keeps to the limit, so the upload checks it.
   */
  choose: (limit: number) => Promise<File[]>;
};

/** The photographs of the device this runs on. The one line an app changes. */
export const photoSource: PhotoSource = webPhotoSource();
