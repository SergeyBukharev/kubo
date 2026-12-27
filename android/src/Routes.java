package site.buharev.kubo;

import java.util.regex.Pattern;

final class Routes {
    static final String HOME = "https://localhost/kubo/";
    static final String PUBLIC = "https://buharev.site/kubo/";
    private static final Pattern PATH = Pattern.compile("[a-zA-Z0-9_-][a-zA-Z0-9_.-]*(/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)*");

    // Work with the encoded URL. A bundled asset never needs percent decoding.
    static String asset(String url) {
        if (url == null || !url.startsWith(HOME)) return null;
        String path = url.substring(HOME.length()).split("[?#]", 2)[0];
        if (path.isEmpty()) return "index.html";
        return PATH.matcher(path).matches() ? path : null;
    }

    static boolean page(String url) {
        String path = asset(url);
        return "index.html".equals(path) || "room.html".equals(path) || "editor.html".equals(path) || "licenses.html".equals(path);
    }

    static String launch(String url) {
        if (url == null || !url.startsWith(PUBLIC)) return HOME;
        String local = HOME + url.substring(PUBLIC.length());
        return page(local) ? local : HOME;
    }
}
