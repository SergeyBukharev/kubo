import com.android.apksig.ApkSigner;
import com.android.apksig.ApkVerifier;
import com.android.apksig.KeyConfig;

import java.io.File;
import java.security.KeyStore;
import java.security.PrivateKey;
import java.security.cert.X509Certificate;
import java.util.List;

// Runs on the build computer. Neither this code nor the key is included in the APK.
class SignApk {
    public static void main(String[] args) throws Exception {
        char[] password = System.getenv("KUBO_TEST_STORE_PASS").toCharArray();
        KeyStore store = KeyStore.getInstance(new File(args[0]), password);
        X509Certificate cert = (X509Certificate) store.getCertificate("kubo");
        PrivateKey key = (PrivateKey) store.getKey("kubo", password);
        ApkSigner.SignerConfig signer = new ApkSigner.SignerConfig.Builder(
                "KUBO", new KeyConfig.Jca(key), List.of(cert)).build();
        File apk = new File(args[2]);
        new ApkSigner.Builder(List.of(signer))
                .setInputApk(new File(args[1])).setOutputApk(apk)
                .setV1SigningEnabled(false).setV2SigningEnabled(true)
                .setV3SigningEnabled(true).setV4SigningEnabled(false).build().sign();
        ApkVerifier.Result result = new ApkVerifier.Builder(apk).build().verify();
        if (!result.isVerified() || !result.isVerifiedUsingV2Scheme()
                || !result.isVerifiedUsingV3Scheme() || !result.getSignerCertificates().contains(cert)) {
            throw new IllegalStateException("APK verification failed: " + result.getAllErrors());
        }
        System.out.println("APK signatures verified (v2 + v3).");
    }
}
