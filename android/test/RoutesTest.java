package site.buharev.kubo;

import java.util.Objects;

public final class RoutesTest {
    private static void check(Object expected, Object actual) {
        if (!Objects.equals(expected, actual)) {
            throw new AssertionError("Expected " + expected + ", got " + actual);
        }
    }

    public static void main(String[] args) {
        String home = "https://localhost/kubo/";
        String publicHome = "https://buharev.site/kubo/";
        String map = "?level=map#map=AbCde-_09";
        check("index.html", Routes.asset(home + map));
        check("editor.html", Routes.asset(home + "editor.html?preview=123"));
        check("vendor/addons/loaders/GLTFLoader.js", Routes.asset(home + "vendor/addons/loaders/GLTFLoader.js?v=1"));
        check(home + map, Routes.launch(publicHome + map));
        check(home + "editor.html" + map, Routes.launch(publicHome + "editor.html" + map));
        check(true, Routes.page(home + "licenses.html"));
        check(home + "room.html", Routes.launch(publicHome + "room.html"));
        check(false, Routes.page(home + "game.js"));
        check(false, Routes.page(publicHome));
        for (String bad : new String[] {null, "", "file:///kubo/index.html",
                "http://localhost/kubo/", "https://localhost:9000/kubo/", "https://localhost/",
                "https://localhost.example.org/kubo/", "https://localhost@example.org/kubo/",
                home + "../private", home + "%2e%2e/private", home + "nested/../private",
                home + "/absolute", home + "a%2fb", home + "a\\b", home + ".env"}) {
            check(null, Routes.asset(bad));
        }
        for (String bad : new String[] {null, "", "javascript:alert(1)", "https://example.org/kubo/",
                "https://buharev.site@evil.example/kubo/", "https://buharev.site:8888/kubo/",
                "https://buharev.site/", publicHome + "../private", publicHome + "vendor/file.js"}) {
            check(home, Routes.launch(bad));
        }
        System.out.println("Local pages, asset paths and Android app links verified.");
    }
}
