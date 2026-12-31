export const MAX_PHOTOS = 6

// The address the upload button gives back, and nothing looser. Cloudinary can
// also serve pictures from other accounts, or pull them in from other sites,
// and those can be swapped after they have been checked.
export function isMerqtPhoto(url: string): boolean {
  const start = `https://res.cloudinary.com/${process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME}/image/upload/`
  return url.startsWith(start) && /^(v\d+\/)?[\w-]+(\/[\w-]+)*\.[a-z]{3,4}$/i.test(url.slice(start.length))
}
