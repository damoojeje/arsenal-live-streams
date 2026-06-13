import { GetServerSideProps } from 'next';

/**
 * Legacy /channels page retired — it used the dead DaddyLive source and showed
 * 0 channels. The working 24/7 channel wall is the Heritage grid at
 * /category/channels/all (resolver-backed Pluto + Free Sports). Redirect any
 * old links/bookmarks there.
 */
export const getServerSideProps: GetServerSideProps = async () => ({
  redirect: { destination: '/category/channels/all', permanent: false },
});

export default function ChannelsRedirect() {
  return null;
}
