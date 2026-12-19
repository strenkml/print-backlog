const DEFAULT_SERVER = "https://ntfy.sh";

/** Setup steps for phone push, shown under the notification switches. */
export function NtfyHelp({ server }: { server: string | null }) {
  const shown = server ?? DEFAULT_SERVER;
  const isDefault = shown.replace(/^https?:\/\//, "") === "ntfy.sh";
  return (
    <details className="group max-w-xl rounded-lg border border-zinc-200 bg-card px-4 py-3 text-sm">
      <summary className="cursor-pointer select-none font-medium marker:text-zinc-400">How to get push notifications on your phone</summary>
      <div className="mt-3 space-y-3 text-zinc-700">
        <p>
          Push notifications use <a href="https://ntfy.sh" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">ntfy</a>, a
          free app. Each person gets their own private topic, and the app sends it a message when something happens to one of your prints.
        </p>
        <ol className="list-decimal space-y-2 pl-5">
          <li>
            Install the ntfy app: <strong>ntfy</strong> on the App Store (iPhone), Google Play or F-Droid (Android). On a computer you can use the web
            app at <code className="rounded bg-zinc-100 px-1 py-0.5 text-zinc-800">{shown}</code> instead.
          </li>
          <li>Turn on <strong>Push notifications (ntfy)</strong> above and press <strong>Save</strong>. Your topic name appears under the checkbox. Press <strong>Copy</strong> next to it.</li>
          <li>
            In the ntfy app, tap <strong>+</strong> and choose <strong>Subscribe to topic</strong>. Paste your topic name.
            {isDefault ? (
              <> Leave &ldquo;Use another server&rdquo; off.</>
            ) : (
              <>
                {" "}Turn on <strong>Use another server</strong> and enter <code className="rounded bg-zinc-100 px-1 py-0.5 text-zinc-800 select-all">{shown}</code>.
              </>
            )}
          </li>
          <li>Come back here and press <strong>Send test push</strong>. A message should arrive on your phone within a few seconds.</li>
        </ol>
        <p className="text-xs text-zinc-500">
          Anyone who knows your topic name can read your notifications, so keep it to yourself. If you want a new one, turn push off, save, then turn it on
          and save again, and subscribe to the new name. Allow notifications for the ntfy app in your phone settings, or nothing will show up.
        </p>
        {!server && (
          <p className="text-xs text-amber-900">No ntfy server is set yet. Ask an admin to add one under Admin &gt; Settings before sending a test.</p>
        )}
      </div>
    </details>
  );
}
