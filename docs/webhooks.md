# Webhooks

A webhook is an HTTP request dmdl sends to another service. Add as many as you want in **Settings → Webhooks**. Each one has a method, a URL, optional headers and either no body or a [Mustache](https://mustache.github.io/mustache.5.html) template body. A webhook failure never affects the download.

A webhook can be sent automatically on any of these events, and/or be available for manual dispatch from any download on the **Downloads** page:

| Event | When |
| --- | --- |
| `download.requested` | The download was created (once). |
| `download.transferring` | It starts transferring, including after a resume or a retry. |
| `download.needs_action` | It waits for you to choose a file. |
| `download.paused` | It was paused. |
| `download.failed` | It failed. |
| `download.cancelled` | It was cancelled. |
| `download.completed` | The file was placed in its destination. |

The URL, header values and body can use these variables: `{{event}}` (empty for a manual dispatch), `{{trigger}}` (`automatic` or `manual`), `{{#manual}}…{{/manual}}`, `{{timestamp}}`, `{{download.id}}`, `{{download.state}}`, `{{title}}`, `{{category}}`, `{{year}}`, `{{season}}`, `{{episode}}`, `{{episodeTitle}}`, `{{posterUrl}}`, `{{provider}}`, and `{{path}}` / `{{size}}` on completion or `{{error}}` on failure. A section such as `{{#error}}…{{/error}}` is only rendered when the value exists. Values are URL-encoded in the URL and JSON-escaped in the body when the `Content-Type` header is JSON.

Use **Preview** to see the rendered request and **Test connection** to send one real request with sample data before saving. Every delivery is listed on its download; a failed automatic delivery can be resent from there. There is no automatic retry.

Presets fill the form for a **Jellyfin 10.11+** library refresh, a **Home Assistant** webhook trigger and **ntfy**. Replace the placeholders in capitals. URLs and header values are treated as secrets because they often contain tokens.

## Example: phone notification through Home Assistant

1. In dmdl, add a webhook from the **Home Assistant** preset and set its URL to `http://<home-assistant>:8123/api/webhook/dmdl-downloads`.
2. In Home Assistant, add an automation such as:

   ```yaml
   alias: dmdl download finished
   triggers:
     - trigger: webhook
       webhook_id: dmdl-downloads
       allowed_methods: [POST]
       local_only: true
   conditions:
     - condition: template
       value_template: "{{ trigger.json.event == 'download.completed' }}"
   actions:
     - action: notify.mobile_app_your_phone
       data:
         title: Download finished
         message: "{{ trigger.json.title }}"
   ```

`local_only: true` requires dmdl to reach Home Assistant from your local network.
