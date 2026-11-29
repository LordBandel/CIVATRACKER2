export function crearLectorQR({
    video,
    onResult,
    onError,
    onClose
}) {
    const canvas = document.createElement('canvas');

    const ctx = canvas.getContext('2d', {
        willReadFrequently: true
    });

    let stream = null;
    let frame = null;
    let generation = 0;

    function detener() {
        generation++;

        if (frame !== null) {
            cancelAnimationFrame(frame);
            frame = null;
        }

        stream?.getTracks().forEach(track => track.stop());

        stream = null;
        video.srcObject = null;

        onClose?.();
    }

    async function iniciar() {
        detener();

        const actual = ++generation;

        try {
            if (!window.isSecureContext) {
                throw new Error('La cámara requiere HTTPS o localhost.');
            }

            if (!navigator.mediaDevices?.getUserMedia) {
                throw new Error('Cámara no disponible.');
            }

            if (typeof window.jsQR !== 'function' || !ctx) {
                throw new Error('No se pudo cargar la librería jsQR.');
            }

            const nuevoStream = await navigator.mediaDevices.getUserMedia({
                video: {
                    facingMode: { ideal: 'environment' }
                },
                audio: false
            });

            if (actual !== generation) {
                nuevoStream.getTracks().forEach(t => t.stop());
                return;
            }

            stream = nuevoStream;
            video.srcObject = stream;

            await video.play();

            if (actual !== generation) return;

            let ultimaLectura = 0;

            function escanear(timestamp) {
                if (actual !== generation) return;

                try {
                    if (
                        video.videoWidth &&
                        video.videoHeight &&
                        timestamp - ultimaLectura >= 150
                    ) {
                        ultimaLectura = timestamp;

                        const scale = Math.min(
                            1,
                            900 / video.videoWidth,
                            900 / video.videoHeight
                        );

                        canvas.width = Math.max(
                            1, Math.round(video.videoWidth * scale)
                        );

                        canvas.height = Math.max(
                            1, Math.round(video.videoHeight * scale)
                        );

                        ctx.drawImage(
                            video, 0, 0, canvas.width, canvas.height
                        );

                        const pixels = ctx.getImageData(
                            0, 0, canvas.width, canvas.height
                        );

                        const qr = window.jsQR(
                            pixels.data,
                            pixels.width,
                            pixels.height
                        );

                        if (qr?.data) {
                            detener();
                            onResult(qr.data);
                            return;
                        }
                    }

                    frame = requestAnimationFrame(escanear);

                } catch (error) {
                    detener();
                    onError(error.message);
                }
            }

            frame = requestAnimationFrame(escanear);

        } catch (error) {
            if (actual !== generation) return;

            detener();

            onError(
                error.name === 'NotAllowedError'
                    ? 'Debes permitir el acceso a la cámara.'
                    : error.name === 'NotFoundError'
                        ? 'No se encontró una cámara disponible.'
                        : error.message
            );
        }
    }

    return { iniciar, detener };
}