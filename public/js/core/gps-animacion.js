
export function crearAnimador(L) {
    let frame = null;

    function detener() {
        if (frame !== null) {
            cancelAnimationFrame(frame);
            frame = null;
        }
    }

    function activo() {
        return frame !== null;
    }

    function mover(marker, trayecto, duracion = 4500) {
        detener();

        const puntos = (trayecto || [])

            .filter(p =>
                p.lat != null &&
                p.lng != null &&
                Number.isFinite(Number(p.lat)) &&
                Number.isFinite(Number(p.lng))
            )

            .map(p => L.latLng(
                Number(p.lat),
                Number(p.lng)
            ));

        if (!puntos.length) return;

        if (puntos.length === 1) {
            marker.setLatLng(puntos[0]);
            return;
        }

        const acumuladas = [0];

        for (let i = 1; i < puntos.length; i++) {
            acumuladas.push(
                acumuladas[i - 1] +
                puntos[i - 1].distanceTo(puntos[i])
            );
        }

        const total = acumuladas.at(-1);

        if (!(total > 0)) {
            marker.setLatLng(puntos.at(-1));
            return;
        }

        const inicio = performance.now();

        const tiempo = Math.max(
            500,
            Math.min(60000, Number(duracion) || 4500)
        );

        function animar(ahora) {
            const progreso = Math.min(
                1,
                (ahora - inicio) / tiempo
            );

            const avance = progreso * total;

            let i = 1;

            while (
                i < puntos.length - 1 &&
                acumuladas[i] < avance
            ) {
                i++;
            }

            const a = puntos[i - 1];
            const b = puntos[i];

            const longitud =
                acumuladas[i] - acumuladas[i - 1];

            const t = longitud > 0
                ? (avance - acumuladas[i - 1]) / longitud
                : 1;

            marker.setLatLng([
                a.lat + (b.lat - a.lat) * t,
                a.lng + (b.lng - a.lng) * t
            ]);

            if (progreso < 1) {
                frame = requestAnimationFrame(animar);

            } else {
                marker.setLatLng(puntos.at(-1));
                frame = null;
            }
        }

        frame = requestAnimationFrame(animar);
    }

    return {
        mover,
        detener,
        activo
    };
}
