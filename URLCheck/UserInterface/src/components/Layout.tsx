import React from "react";

/**
 * Shared page shell used by every full-page view. The look, the stacking and the entry animation all
 * come from `.page` in globals.scss; only the optional width cap is this component's own business.
 */
export const PageContainer: React.FC<React.ComponentProps<"div"> & { $maxWidth?: number }> = ({
    $maxWidth,
    className,
    style,
    ...rest
}) => (
    <div
        className={className ? `page ${className}` : "page"}
        style={$maxWidth ? {...style, maxWidth: $maxWidth} : style}
        {...rest}
    />
);

/** Shared card surface; the border, the elevation and the hover lift are the `.card` class. */
export const Card: React.FC<React.ComponentProps<"div">> = ({className, ...rest}) => (
    <div className={className ? `card ${className}` : "card"} {...rest}/>
);

/** A card that stacks its children vertically. */
export const StackCard: React.FC<React.ComponentProps<"div">> = ({className, ...rest}) => (
    <div className={className ? `card card--stack ${className}` : "card card--stack"} {...rest}/>
);

/** Card section heading. */
export const SectionTitle: React.FC<React.ComponentProps<"h3">> = ({className, ...rest}) => (
    <h3 className={className ? `section-title ${className}` : "section-title"} {...rest}/>
);
